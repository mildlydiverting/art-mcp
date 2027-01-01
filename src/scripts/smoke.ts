/**
 * End-to-end smoke test against the live museum APIs.
 *
 * Museum APIs rot silently — endpoints get retired, hosts start challenging
 * bots, response shapes drift. Nothing in this repo would notice, because the
 * providers only run when a model calls them. This script exercises the full
 * search -> detail -> image path for every provider and exits non-zero when a
 * source that used to work stops working.
 *
 * Run locally with `npm run smoke`, or name sources to check only those:
 * `npm run smoke -- getty met`. GitHub runs it weekly (smoke.yml).
 */
import { HttpError } from "../lib/http.js";
import { fetchImage } from "../lib/image.js";
import { getProvider } from "../providers/index.js";
import type { Provider, Source } from "../types.js";

/** A query known to return results, so a miss means the API changed. */
const QUERIES: Record<Source, string> = {
  met: "Rembrandt",
  artic: "Hokusai",
  cleveland: "Monet",
  harvard: "Van Gogh",
  rijksmuseum: "Rembrandt",
  nationalgallery: "Titian",
  whitney: "Hopper",
  smk: "Hammershøi",
  risd: "Hokusai",
  getty: "Irises",
  vam: "Hokusai",
  smithsonian: "Bembe mask",
  // Japan Search catalogs in Japanese; an English query tests nothing useful.
  japansearch: "北斎",
  tepapa: "korowai",
  europeana: "Vermeer",
  "europeana-archives": "Dickens",
  // French-language catalogue.
  parismusees: "Monet",
  puam: "Degas",
  mds: "Wedgwood jasperware teapot",
  wellcome: "Gillray",
  "wellcome-library": "Culpeper herbal",
  nasa: "Hokusai",
  fng: "Halonen",
  wikidata: "Tarsila do Amaral",
};

/**
 * Checks we already know fail, with the reason. These are reported but do not
 * fail the run — an alert that is always on teaches everyone to ignore
 * it. They are still worth running: if one starts passing, we want to know.
 */
const KNOWN_BROKEN: Partial<Record<Source, { step: Step; reason: string }>> = process.env
  .GITHUB_ACTIONS
  ? { harvard: { step: "image", reason: "refuses GitHub's servers; fine from a home connection" } }
  : {};

/** Sources that publish no image URLs by design, so there is no image step to run. */
const METADATA_ONLY: ReadonlySet<Source> = new Set<Source>(["risd"]);

/** Sources whose search results carry no image URLs: try the detail record's. */
const IMAGE_FROM_DETAIL: ReadonlySet<Source> = new Set<Source>(["mds"]);

type Step = "search" | "detail" | "image";
type Status = "pass" | "fail" | "skip" | "known-broken";

interface StepResult {
  step: Step;
  status: Status;
  ms: number;
  detail: string;
}

interface SourceResult {
  source: Source;
  status: Status;
  steps: StepResult[];
}

/**
 * Time an operation, reporting elapsed ms on failure too — an instant DNS
 * blip and a 15s timeout are very different diagnoses and otherwise look
 * identical in the log.
 */
async function timed<T>(fn: () => Promise<T>): Promise<[T, number]> {
  const started = Date.now();
  try {
    const value = await fn();
    return [value, Date.now() - started];
  } catch (err) {
    throw new TimedError(err, Date.now() - started);
  }
}

class TimedError extends Error {
  constructor(
    readonly cause: unknown,
    readonly ms: number,
  ) {
    super(describe(cause));
  }
}

/** Elapsed ms for a thrown error, when it came through `timed`. */
function elapsed(err: unknown): number {
  return err instanceof TimedError ? err.ms : 0;
}

const RETRIES = 2;

/**
 * Time an operation, retrying transient failures with a growing backoff.
 *
 * Without this a single dropped connection fails the run and files
 * an issue about a museum that was never down, which is the fastest way to
 * make the alert worthless.
 */
async function attempt<T>(fn: () => Promise<T>): Promise<[T, number]> {
  let last: unknown;
  for (let tries = 0; tries <= RETRIES; tries++) {
    try {
      return await timed(fn);
    } catch (err) {
      last = err;
      // A refused key or request will be refused again: don't keep asking.
      if (refused(err)) break;
      if (tries < RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, 2000 * (tries + 1)));
      }
    }
  }
  throw last;
}

function refused(err: unknown): boolean {
  const cause = err instanceof TimedError ? err.cause : err;
  return cause instanceof HttpError && (cause.status === 401 || cause.status === 403);
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** How many different hosts to try. Aggregators link images on many museums' servers. */
const IMAGE_HOSTS = 3;

/** The first image URL from each of the first few hosts in the results. */
function imageUrls(works: { thumbnailUrl?: string; imageUrl?: string }[]): string[] {
  const byHost = new Map<string, string>();
  for (const work of works) {
    const url = work.thumbnailUrl || work.imageUrl;
    if (!url) continue;
    const host = new URL(url).host;
    if (!byHost.has(host)) byHost.set(host, url);
  }
  return [...byHost.values()].slice(0, IMAGE_HOSTS);
}

/** Run search -> detail -> image for one provider, collecting per-step results. */
async function checkProvider(provider: Provider): Promise<SourceResult> {
  const source = provider.id;
  const steps: StepResult[] = [];

  const record = (step: Step, status: Status, ms: number, detail: string) => {
    const known = KNOWN_BROKEN[source];
    // Downgrade an expected failure so it reports without breaking the build,
    // and flag the happy surprise when it starts working again.
    if (known?.step === step) {
      if (status === "fail") {
        steps.push({ step, status: "known-broken", ms, detail: `${detail} (expected: ${known.reason})` });
        return;
      }
      if (status === "pass") {
        steps.push({ step, status: "pass", ms, detail: `${detail} — NOTE: previously broken, now working` });
        return;
      }
    }
    steps.push({ step, status, ms, detail });
  };

  // --- search ---
  let results;
  try {
    const [found, ms] = await attempt(() => provider.search(QUERIES[source], 10, { withImages: true }));
    results = found;
    if (found.length === 0) {
      record("search", "fail", ms, `"${QUERIES[source]}" returned 0 results`);
      return { source, status: "fail", steps };
    }
    const bad = found.find((a) => !a.id || !a.title);
    if (bad) {
      record("search", "fail", ms, `result missing id or title: ${JSON.stringify(bad)}`);
      return { source, status: "fail", steps };
    }
    record("search", "pass", ms, `${found.length} results, first: ${found[0].title}`);
  } catch (err) {
    record("search", "fail", elapsed(err), describe(err));
    return { source, status: "fail", steps };
  }

  // --- detail ---
  let detailImage: string | undefined;
  try {
    const [detail, ms] = await attempt(() => provider.getArtwork(results[0].id));
    detailImage = detail.thumbnailUrl || detail.imageUrl;
    if (!detail.title) {
      record("detail", "fail", ms, `id ${results[0].id} returned no title`);
    } else {
      record("detail", "pass", ms, `${detail.title}${detail.artist ? ` — ${detail.artist}` : ""}`);
    }
  } catch (err) {
    record("detail", "fail", elapsed(err), `id ${results[0].id}: ${describe(err)}`);
  }

  // --- image ---
  // Not every record is illustrated, so take the first hit that offers a URL
  // rather than assuming the top result does.
  const fromDetail = IMAGE_FROM_DETAIL.has(source);
  const withImage = fromDetail
    ? detailImage && { thumbnailUrl: detailImage, imageUrl: detailImage }
    : results.find((a) => a.thumbnailUrl || a.imageUrl);
  if (METADATA_ONLY.has(source)) {
    record("image", "skip", 0, "metadata-only source: no image URLs");
  } else if (!withImage && fromDetail) {
    record("image", "skip", 0, "first record links no image file");
  } else if (!withImage) {
    record("image", "fail", 0, `no result out of ${results.length} had an image URL`);
  } else {
    // One contributor's server being down does not mean the source is broken.
    const failures: string[] = [];
    let ms = 0;
    let passed: string | undefined;
    for (const url of imageUrls(fromDetail ? [withImage] : results)) {
      try {
        const [image, took] = await attempt(() => fetchImage(url));
        ms = took;
        const bytes = Buffer.from(image.base64, "base64").length;
        // A challenge page or error placeholder still parses as a body, so
        // require enough bytes to plausibly be an actual image.
        if (bytes >= 1024) {
          passed = `${(bytes / 1024).toFixed(0)}KB ${image.mimeType}`;
          break;
        }
        failures.push(`${url} returned only ${bytes} bytes`);
      } catch (err) {
        ms = elapsed(err);
        failures.push(`${url}: ${describe(err)}`);
      }
    }
    const failed = failures.join("; ");
    if (passed) record("image", "pass", ms, failed ? `${passed} (after ${failed})` : passed);
    else record("image", "fail", ms, failed);
  }

  const status: Status = steps.some((s) => s.status === "fail") ? "fail" : "pass";
  return { source, status, steps };
}

const ICON: Record<Status, string> = {
  pass: "✅",
  fail: "❌",
  skip: "⏭️",
  "known-broken": "⚠️",
};

async function main(): Promise<void> {
  const all = Object.keys(QUERIES) as Source[];
  const named = process.argv.slice(2);
  const unknown = named.filter((name) => !all.includes(name as Source));
  if (unknown.length) throw new Error(`unknown source: ${unknown.join(", ")}`);
  const sources = named.length ? (named as Source[]) : all;

  const results = await Promise.all(
    sources.map(async (source): Promise<SourceResult> => {
      const provider = getProvider(source);
      if (!provider) {
        return {
          source,
          status: "fail",
          steps: [{ step: "search", status: "fail", ms: 0, detail: "no provider registered" }],
        };
      }
      // Harvard needs a key. Missing credentials in CI is a configuration
      // choice, not an outage, so skip rather than fail.
      if (!provider.isAvailable()) {
        return {
          source,
          status: "skip",
          steps: [{ step: "search", status: "skip", ms: 0, detail: "unavailable (API key not configured)" }],
        };
      }
      return checkProvider(provider);
    }),
  );

  const lines: string[] = [];
  for (const result of results) {
    lines.push(`${ICON[result.status]} ${result.source}`);
    for (const step of result.steps) {
      lines.push(`   ${ICON[step.status]} ${step.step} (${step.ms}ms) — ${step.detail}`);
    }
  }

  const failed = results.filter((r) => r.status === "fail");
  const summary =
    `${results.filter((r) => r.status === "pass").length} passed, ` +
    `${failed.length} failed, ` +
    `${results.filter((r) => r.status === "skip").length} skipped`;

  const report = [...lines, "", summary].join("\n");
  console.log(report);

  // Hand the report to the workflow so it can paste it into an issue.
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(summaryPath, `## art-mcp smoke test\n\n\`\`\`\n${report}\n\`\`\`\n`);
  }
  const outputPath = process.env.GITHUB_OUTPUT;
  if (outputPath) {
    const { appendFileSync } = await import("node:fs");
    const delimiter = `EOF_${Date.now()}`;
    appendFileSync(outputPath, `report<<${delimiter}\n${report}\n${delimiter}\n`);
    appendFileSync(outputPath, `tested=${sources.join(",")}\n`);
    appendFileSync(outputPath, `failed=${failed.map((f) => f.source).join(",")}\n`);
  }

  if (failed.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error(`smoke test crashed: ${describe(err)}`);
  process.exit(1);
});
