/**
 * Turn smoke test results into at most one GitHub issue, and touch it only when
 * something changes. An alert that repeats itself teaches people to ignore it.
 *
 * A museum must fail twice, hours apart, before it is reported:
 *   first   tests everything; new failures become suspects, reported to nobody
 *   second  tests the suspects again; those that still fail are reported
 *   manual  tests everything; can record a recovery, never raises an alert
 *
 * Run by .github/workflows/smoke.yml after smoke.ts.
 */
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export type Pass = "first" | "second" | "manual";

/** The issue's title is also its memory of which sources are failing. */
const TITLE = "Museum sources failing: ";
const LABEL = "museum-down";

export const list = (text = ""): string[] =>
  text.split(",").map((s) => s.trim()).filter(Boolean).sort();

export const sourcesInTitle = (title: string): string[] =>
  title.startsWith(TITLE) ? list(title.slice(TITLE.length)) : [];

export interface Decision {
  /** Sources the issue should now list. */
  failing: string[];
  added: string[];
  recovered: string[];
  /** Newly failing sources to test again later. */
  suspects: string[];
}

export function decide(
  pass: Pass,
  { tested, failed, known }: { tested: string[]; failed: string[]; known: string[] },
): Decision {
  const fresh = failed.filter((s) => !known.includes(s));
  // A known failure stays listed until it is tested again and does not fail.
  const still = known.filter((s) => failed.includes(s) || !tested.includes(s));
  const added = pass === "second" ? fresh : [];
  return {
    failing: [...still, ...added].sort(),
    added,
    recovered: known.filter((s) => !still.includes(s)),
    suspects: pass === "first" ? fresh : [],
  };
}

interface Issue {
  number: number;
  title: string;
}

type Api = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export function githubApi(repo: string, token: string): Api {
  return async <T>(method: string, path: string, body?: unknown) => {
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "art-mcp-smoke",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      const hint = res.status === 410 ? " Are Issues switched on in the repo's settings?" : "";
      throw new Error(`GitHub ${method} ${path} failed with status ${res.status}.${hint}`);
    }
    return (await res.json()) as T;
  };
}

export async function updateIssue(
  api: Api,
  pass: Pass,
  results: { tested: string[]; failed: string[]; report: string; runUrl: string },
): Promise<Decision> {
  const [issue] = await api<Issue[]>("GET", `/issues?state=open&labels=${LABEL}`);
  const known = issue ? sourcesInTitle(issue.title) : [];
  const decision = decide(pass, { ...results, known });
  const { failing, added, recovered } = decision;
  if (!added.length && !recovered.length) return decision;

  const details = `\`\`\`\n${results.report}\n\`\`\`\n\n[Full run log](${results.runUrl})`;
  const title = TITLE + failing.join(", ");
  if (!issue) {
    const intro = `Failed twice, a few hours apart: **${added.join(", ")}**`;
    await api("POST", "/issues", { title, labels: [LABEL], body: `${intro}\n\n${details}` });
    return decision;
  }
  const news = [
    added.length ? `Now failing too: **${added.join(", ")}**` : "",
    recovered.length ? `Working again: **${recovered.join(", ")}**` : "",
  ].filter(Boolean);
  await api("POST", `/issues/${issue.number}/comments`, { body: `${news.join("\n")}\n\n${details}` });
  await api("PATCH", `/issues/${issue.number}`, failing.length ? { title } : { state: "closed" });
  return decision;
}

async function main(): Promise<void> {
  const env = process.env;
  // No report means the test itself crashed: fail loudly, there is nothing to compare.
  if (!env.REPORT) throw new Error("the smoke test produced no report");
  const { suspects, added, recovered, failing } = await updateIssue(
    githubApi(env.GITHUB_REPOSITORY ?? "", env.GITHUB_TOKEN ?? ""),
    env.PASS as Pass,
    {
      tested: list(env.TESTED),
      failed: list(env.FAILED),
      report: env.REPORT,
      runUrl: `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`,
    },
  );
  console.log(JSON.stringify({ suspects, added, recovered, failing }));
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `suspects=${suspects.join(" ")}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
