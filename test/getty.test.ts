// Getty search: the website's search service first, SPARQL when that fails.
// Hit shapes follow live responses seen on 2026-12-27.
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { gettyProvider } from "../src/providers/getty.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Answer each request by which Getty service it goes to; record what was asked. */
function stub(answers: { site?: () => Response; sparql?: (query: string) => Response; record?: () => Response }) {
  const urls: URL[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    urls.push(url);
    const answer = url.pathname.endsWith("/api/search")
      ? answers.site?.()
      : url.pathname.endsWith("/sparql")
        ? answers.sparql?.(url.searchParams.get("query") ?? "")
        : answers.record?.();
    if (!answer) throw new Error(`Unexpected request: ${url}`);
    return answer;
  }) as typeof fetch;
  return urls;
}

const IRISES = "c88b3df0-de91-4f5b-a9ef-7b2b9a6d8abb";
const irises = {
  id: `object/${IRISES}`,
  primary_name: "Irises",
  producers: [{ primary_name: "Vincent van Gogh", description: "Vincent van Gogh (Dutch, 1853 - 1890)" }],
  accession_number: "90.PA.20",
  date_created: "1889",
  slug_with_path: "/object/103JNH",
  manifest: { thumbUuid: "8c255d80-7382-46db-9fa8-892c0d37247e" },
};

describe("Getty search", () => {
  it("maps a website hit, with its page and bounded images", async () => {
    const urls = stub({ site: () => json({ data: [irises] }) });
    assert.deepEqual(await gettyProvider.search("van gogh irises", 5), [
      {
        source: "getty",
        id: IRISES,
        title: "Irises",
        artist: "Vincent van Gogh (Dutch, 1853 - 1890)",
        date: "1889",
        imageUrl: "https://media.getty.edu/iiif/image/8c255d80-7382-46db-9fa8-892c0d37247e/full/^843,/0/default.jpg",
        thumbnailUrl: "https://media.getty.edu/iiif/image/8c255d80-7382-46db-9fa8-892c0d37247e/full/^200,/0/default.jpg",
        museumUrl: "https://www.getty.edu/art/collection/object/103JNH",
      },
    ]);
    assert.equal(urls.length, 1);
    assert.equal(urls[0].searchParams.get("q"), "van gogh irises");
    assert.equal(urls[0].searchParams.get("size"), "5");
  });

  it("keeps attribution wording and drops unknown makers", async () => {
    stub({
      site: () =>
        json({
          data: [
            {
              id: "object/86182571-08f4-45d0-8646-8156ae68d6af",
              primary_name: "Apulian Red-Figure Lekanis",
              producers: [
                { primary_name: "Stoke-on-Trent Painter", description: "Attributed to a Follower of the Stoke-on-Trent Painter" },
                { primary_name: "Unknown", description: "Unknown maker, British" },
              ],
            },
          ],
        }),
    });
    const [work] = await gettyProvider.search("lekanis", 1);
    assert.equal(work.artist, "Attributed to a Follower of the Stoke-on-Trent Painter");
    assert.equal(work.imageUrl, undefined);
    assert.equal(work.museumUrl, undefined);
  });

  it("returns nothing, without falling back, when nothing matches", async () => {
    const urls = stub({ site: () => json({ total: 0, data: [] }) });
    assert.deepEqual(await gettyProvider.search("zzqqxx", 5), []);
    assert.equal(urls.length, 1);
  });

  for (const [name, site] of [
    ["fails", () => json({}, 500)],
    ["changes shape", () => json({ hits: [] })],
  ] as const) {
    it(`falls back to SPARQL when the website search ${name}`, async () => {
      const o = { value: `https://data.getty.edu/museum/collection/object/${IRISES}` };
      stub({
        site,
        sparql: (query) =>
          json({
            results: {
              bindings: query.includes("E21_Person")
                ? []
                : [{ o, label: { value: "Irises (90.PA.20)" }, date: { value: "1889-01-01T00:00:00Z" } }],
            },
          }),
      });
      const [work] = await gettyProvider.search("irises", 5);
      assert.equal(work.id, IRISES);
      assert.equal(work.title, "Irises");
      assert.equal(work.date, "1889");
    });
  }

  it("says to try later, and why, when both fail", async () => {
    stub({ site: () => json({}, 503), sparql: () => json({}, 401) });
    await assert.rejects(gettyProvider.search("irises", 5), /unavailable at the moment; try again later.*503.*401/);
  });
});

describe("Getty accession numbers", () => {
  it("accepts only an exact match from the loose website search", async () => {
    stub({
      site: () => json({ data: [{ ...irises, accession_number: "90.PA.200" }] }),
    });
    await assert.rejects(gettyProvider.getArtwork("90.PA.20"), /No Getty artwork found for '90\.PA\.20'/);
  });

  it("opens the record it finds", async () => {
    const urls = stub({
      site: () => json({ data: [irises] }),
      record: () =>
        json({
          type: "HumanMadeObject",
          _label: "Irises (90.PA.20)",
          representation: [{ id: "https://media.getty.edu/iiif/image/abc/full/full/0/default.jpg" }],
        }),
    });
    const work = await gettyProvider.getArtwork("90.pa.20");
    assert.equal(work.id, IRISES);
    assert.equal(work.title, "Irises");
    assert.equal(work.imageUrl, "https://media.getty.edu/iiif/image/abc/full/^843,/0/default.jpg");
    assert.equal(urls[1].pathname, `/museum/collection/object/${IRISES}`);
  });
});
