// From a museum's response to a citation. Trimmed copies of live responses seen
// on 2026-12-27.
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cite } from "../src/lib/citation.js";
import { getProvider } from "../src/providers/index.js";
import type { Source } from "../src/types.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function detail(source: Source, id: string, answers: Record<string, unknown>) {
  globalThis.fetch = (async (url: string) => {
    const key = Object.keys(answers).find((k) => String(url).includes(k));
    if (!key) throw new Error(`Unexpected request: ${url}`);
    return new Response(JSON.stringify(answers[key]));
  }) as typeof fetch;
  const work = await getProvider(source)?.getArtwork(id);
  assert.ok(work);
  return work;
}

const aat = (id: string) => ({ id: `http://vocab.getty.edu/aat/${id}`, type: "Type" });
const text = (content: string, kind: string, language: string) => ({
  type: "LinguisticObject", content, classified_as: [aat(kind)], language: [aat(language)],
});
const NL = "300388256";
const EN = "300388277";

const rijks = (rights: string) => ({
  "/200106038": {
    id: "https://id.rijksmuseum.nl/200106038",
    type: "HumanMadeObject",
    identified_by: [
      { type: "Identifier", content: "SK-A-1935", classified_as: [aat("300312355")] },
      { type: "Name", content: "The Stone Bridge", classified_as: [aat("300417200")], language: [aat(EN)] },
    ],
    produced_by: { part: [{ carried_out_by: [{ notation: [{ "@language": "en", "@value": "Rembrandt van Rijn" }] }] }] },
    referred_to_by: [
      text("Aankoop met steun van de Vereniging Rembrandt", "300026687", NL),
      text("Purchased with the support of the Vereniging Rembrandt", "300026687", EN),
      text("olieverf op paneel", "300435429", NL),
      text("oil on panel", "300435429", EN),
    ],
    shows: [{ id: "https://id.rijksmuseum.nl/202106038" }],
    subject_of: [
      {
        digitally_carried_by: [
          { format: "text/html", access_point: [{ id: "https://www.rijksmuseum.nl/nl/collectie/object/SK-A-1935--d27d" }] },
        ],
      },
    ],
  },
  "/202106038": {
    digitally_shown_by: [{ id: "https://id.rijksmuseum.nl/5006" }],
    subject_to: [{ classified_as: [{ id: rights }] }],
  },
  "/5006": { access_point: [{ id: "https://iiif.micr.io/hodeb/full/max/0/default.jpg" }] },
});

describe("Rijksmuseum", () => {
  it("reads the image's rights, the English credit line and the object number", async () => {
    const work = await detail("rijksmuseum", "200106038", rijks("https://creativecommons.org/publicdomain/mark/1.0/"));
    assert.equal(work.licenseName, "Public Domain Mark 1.0");
    assert.equal(work.isPublicDomain, true);
    assert.equal(work.accessionNumber, "SK-A-1935");
    assert.equal(work.medium, "oil on panel");
    assert.equal(cite(work, "credit"), "Rijksmuseum, Amsterdam, Purchased with the support of the Vereniging Rembrandt, SK-A-1935");
    assert.equal(work.museumUrl, "https://www.rijksmuseum.nl/en/collection/object/SK-A-1935--d27d");
    assert.match(work.imageUrl ?? "", /hodeb\/full\/843,/);
  });
  it("says so when the work is in copyright", async () => {
    const work = await detail("rijksmuseum", "200106038", rijks("https://rightsstatements.org/vocab/InC/1.0/"));
    assert.equal(work.licenseName, "In Copyright");
    assert.equal(work.isPublicDomain, undefined);
  });
});

describe("The Met", () => {
  const met = (fields: object) =>
    detail("met", "1", { "/objects/1": { objectID: 1, title: "Irises", objectURL: "https://www.metmuseum.org/art/1", ...fields } });
  it("inverts a name from its sort name, but not an attribution", async () => {
    const own = await met({ artistDisplayName: "Vincent van Gogh", artistAlphaSort: "Gogh, Vincent van", isPublicDomain: true });
    assert.deepEqual(own.makers, [{ name: "Vincent van Gogh", family: "Gogh", given: "Vincent van" }]);
    assert.match(cite(own, "tasl"), /\[CC0 1\.0\]\(https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/\)$/);
    const after = await met({ artistPrefix: "After", artistDisplayName: "Vincent van Gogh", artistAlphaSort: "Gogh, Vincent van", isPublicDomain: true });
    assert.deepEqual(after.makers, [{ name: "After Vincent van Gogh" }]);
  });
  it("passes on a copyright notice", async () => {
    const work = await met({ artistDisplayName: "A", isPublicDomain: false, rightsAndReproduction: "© 2026 Estate of A" });
    assert.equal(work.licenseName, "© 2026 Estate of A");
  });
});

describe("Getty", () => {
  const ID = "c88b3df0-de91-4f5b-a9ef-7b2b9a6d8abb";
  const getty = (statement: object) =>
    detail("getty", ID, {
      [ID]: {
        type: "HumanMadeObject",
        _label: "Irises (90.PA.20)",
        referred_to_by: [
          { type: "LinguisticObject", classified_as: [aat("300055547"), aat("300435434")], ...statement },
        ],
      },
    });
  it("names the image's licence, and adds the credit Getty asks for", async () => {
    const work = await getty({ content: "No Copyright", id: "http://creativecommons.org/publicdomain/zero/1.0/" });
    assert.equal(work.licenseName, "CC0 1.0");
    assert.equal(work.licenseUrl, "https://creativecommons.org/publicdomain/zero/1.0/");
    assert.equal(work.license, "No Copyright. Image: CC0 1.0");
    assert.equal(work.isPublicDomain, true);
    assert.match(cite(work, "credit"), /\. Digital image courtesy of Getty's Open Content Program\.$/);
  });
  it("does not claim Open Content for a work in copyright", async () => {
    const work = await getty({ content: "In Copyright", id: "https://rightsstatements.org/vocab/InC/1.0/" });
    assert.equal(work.licenseName, "In Copyright");
    assert.equal(work.imageCredit, undefined);
  });
});
