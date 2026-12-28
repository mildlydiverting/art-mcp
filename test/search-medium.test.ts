// The medium in search results. Record shapes follow each provider's own types;
// they are not saved live responses.
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { getProvider } from "../src/providers/index.js";
import type { Source } from "../src/types.js";

const KEYS = ["HARVARD_API_KEY", "SMITHSONIAN_API_KEY", "TEPAPA_API_KEY"];
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const key of KEYS) delete process.env[key];
});

/** Search with a canned answer; gives back the medium and everything asked for. */
async function search(source: Source, answer: (url: string) => unknown) {
  for (const key of KEYS) process.env[key] = "k";
  const asked: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push(decodeURIComponent(String(url)) + String(init?.body ?? ""));
    return new Response(JSON.stringify(answer(String(url))));
  }) as typeof fetch;
  const [work] = (await getProvider(source)?.search("x", 1)) ?? [];
  return { medium: work?.medium, asked: asked.join("\n") };
}

const OIL = "Oil on canvas";
const cases: [Source, (url: string) => unknown, RegExp?][] = [
  ["met", (url) => (url.includes("/search") ? { objectIDs: [1] } : { objectID: 1, medium: OIL })],
  ["artic", () => ({ data: [{ id: 1, medium_display: OIL }] }), /fields=\S*medium_display/],
  ["cleveland", () => ({ data: [{ id: 1, technique: OIL }] }), /fields=\S*technique/],
  ["harvard", () => ({ records: [{ objectid: 1, medium: OIL }] })],
  ["whitney", () => ({ data: [{ id: "1", attributes: { medium: OIL } }] })],
  ["puam", () => ({ hits: { hits: [{ _source: { objectid: 1, medium: OIL } }] } })],
  ["nationalgallery", () => ({ hits: { hits: [{ _source: { material: [{ value: OIL }] } }] } }), /"material\.value"/],
  ["smk", () => ({ items: [{ object_number: "1", techniques: [OIL] }] }), /fields=\S*techniques,materials/],
  ["risd", () => [{ id: "1", mediumTechnique: OIL }]],
  ["wellcome", () => ({ results: [{ id: "a", genres: [{ label: OIL }] }] }), /include=\S*genres/],
  ["japansearch", () => ({ list: [{ id: "1", common: { type: [OIL] } }] })],
  ["tepapa", () => ({ results: [{ id: 1, isMadeOfSummary: OIL }] })],
  [
    "smithsonian",
    () => ({ response: { rows: [{ id: "1", content: { freetext: { physicalDescription: [{ label: "Medium", content: OIL }] } } }] } }),
  ],
  [
    "rijksmuseum",
    (url) => (url.includes("/search/") ? { orderedItems: [{ id: "https://id.rijksmuseum.nl/1" }] } : { made_of: [{ notation: [{ "@language": "en", "@value": OIL }] }] }),
  ],
];

describe("search results show the medium", () => {
  for (const [source, answer, request] of cases) {
    it(source, async () => {
      const { medium, asked } = await search(source, answer);
      assert.equal(medium, OIL);
      if (request) assert.match(asked, request);
    });
  }

  it("leaves it out when the museum sends none", async () => {
    assert.equal((await search("cleveland", () => ({ data: [{ id: 1 }] }))).medium, undefined);
  });
});
