// Finnish National Gallery mapping. Records follow the shape of the museum's data
// dump seen on 2027-01-01, trimmed. The search endpoint itself needs a key and has
// not been called.
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cite } from "../src/lib/citation.js";
import { fngProvider } from "../src/providers/fng.js";

const realFetch = globalThis.fetch;
const realKey = process.env.FNG_API_KEY;

const sizes = (id: number) =>
  Object.fromEntries(
    [25, 250, 500, 1000, 2000, 4000].map((w) => [w, `/media-assets/1/jpg/${w}/${id}.jpg`]),
  );

const person = (firstName: string, familyName: string, role: string, attribution?: string) => ({
  firstName,
  familyName,
  role: { en: role },
  attribution: attribution ? { en: attribution } : null,
});

const record = (objectId: number, fields: object = {}) => ({
  objectId,
  inventoryNumber: `C VI ${objectId}`,
  responsibleOrganisation: "Kansallisgalleria / Ateneumin taidemuseo",
  title: { en: "Bathing Children", fi: "Lapset uimassa" },
  yearFrom: 1902,
  people: [person("Hugo", "Simberg", "Artist"), person("Juho", "Karjalainen", "vedostaja")],
  materials: [{ en: "paper" }],
  dimensions: [{ unit: "cm", measurements: [15.5, 12.5], measureType: { en: "artwork dimensions" } }],
  multimedia: [{ license: "CC0", photographer_name: "Jenni Nurminen", jpg: sizes(objectId) }],
  ...fields,
});

let calls: { url: string; body: Record<string, unknown>; key: string | null }[] = [];

function answer(...records: object[]) {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({
      url: String(url),
      body: JSON.parse(String(init?.body)),
      key: new Headers(init?.headers).get("x-api-key"),
    });
    return new Response(JSON.stringify(records));
  }) as typeof fetch;
}

beforeEach(() => {
  process.env.FNG_API_KEY = "test-key";
  calls = [];
});
afterEach(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.FNG_API_KEY;
  else process.env.FNG_API_KEY = realKey;
});

// One test per request would wait five seconds each time (the host's crawl delay),
// so the checks share as few requests as they can.
describe("Finnish National Gallery", () => {
  it("is unavailable without a key", () => {
    delete process.env.FNG_API_KEY;
    assert.equal(fngProvider.isAvailable(), false);
  });

  it("searches once, maps the records, and reads details from that search", async () => {
    answer(
      record(580610),
      record(2, {
        title: { en: "", fi: "Emäntä" },
        people: [person("Albert", "Edelfelt", "Artist", "circle"), person("Anna", "K", "recipient")],
        datePrefix: { en: "circa" },
        yearTo: 1905,
        multimedia: [],
      }),
    );
    const [first, second] = await fngProvider.search("simberg", 5, { withImages: true });

    assert.deepEqual(calls[0].body, { searchTerms: ["simberg"], hasImage: true });
    assert.equal(calls[0].key, "test-key");
    assert.equal(first.artist, "Hugo Simberg");
    assert.equal(first.licenseName, "CC0 1.0");
    assert.equal(first.thumbnailUrl, "https://kokoelma.kansallisgalleria.fi/media-assets/1/jpg/500/580610.jpg");
    assert.equal(second.title, "Emäntä");
    assert.equal(second.language, "fi");
    assert.equal(second.artist, "Circle of Albert Edelfelt");
    assert.equal(second.date, "c. 1902–1905");
    assert.equal(second.licenseName, undefined);
    assert.equal(second.imageUrl, undefined);

    const detail = await fngProvider.getArtwork("580610");
    assert.equal(calls.length, 1, "no second request");
    assert.equal(detail.dimensions, "artwork dimensions: 15.5 × 12.5 cm");
    assert.equal(
      cite(detail, "credit"),
      "Finnish National Gallery / Ateneum Art Museum, C VI 580610. Photo: Finnish National Gallery / Jenni Nurminen",
    );
    assert.match(cite(detail, "tasl"), /^Hugo Simberg \(1902\) _Bathing Children_ - .*CC0 1\.0/);
  });

  it("searches for an id it has not seen, and accepts only that record", async () => {
    answer(record(7), record(8, { multimedia: [{ license: "CC BY 4.0", jpg: sizes(8) }] }));
    const detail = await fngProvider.getArtwork("8");
    assert.deepEqual(calls[0].body, { searchTerms: ["8"] });
    assert.equal(detail.license, "CC BY 4.0");
    assert.equal(detail.licenseUrl, undefined);
    assert.equal(detail.imageCredit, undefined);
  });

  it("says to search first when the id is not found", async () => {
    answer(record(7));
    await assert.rejects(fngProvider.getArtwork("999"), /search for the work first/);
  });
});
