// The credit wording each museum asks for, added to the credit line when the
// record has an image. Wording comes from the official pages linked in RIGHTS.md.
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cite } from "../src/lib/citation.js";
import { getProvider } from "../src/providers/index.js";
import type { Source } from "../src/types.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.PARISMUSEES_API_KEY;
  delete process.env.TEPAPA_API_KEY;
});

async function detail(source: Source, id: string, answer: unknown) {
  globalThis.fetch = (async () => new Response(JSON.stringify(answer))) as typeof fetch;
  const work = await getProvider(source)?.getArtwork(id);
  assert.ok(work);
  return work;
}

describe("V&A", () => {
  const record = { systemNumber: "O1", titles: [{ title: "Vase" }], creditLine: "Given by Mr X", accessionNumber: "C.1-2000" };
  it("credits every image as the terms require", async () => {
    const work = await detail("vam", "O1", { record: { ...record, images: ["2006AA1234"] } });
    assert.equal(work.imageCredit, "© Victoria and Albert Museum, London");
    assert.match(cite(work, "credit"), /\. © Victoria and Albert Museum, London$/);
  });
  it("asks for no image credit when there is no image", async () => {
    const work = await detail("vam", "O1", { record });
    assert.equal(work.imageCredit, undefined);
  });
});

describe("Art Institute of Chicago", () => {
  const artwork = {
    id: 1,
    title: "Water Lilies",
    artist_display: "Claude Monet\nFrench, 1840–1926",
    date_display: "1906",
    image_id: "abc",
    is_public_domain: true,
    credit_line: "Mr. and Mrs. Martin A. Ryerson Collection",
    main_reference_number: "1933.1157",
  };
  it("adds the caption the museum requests, with only the first line of the artist", async () => {
    const work = await detail("artic", "1", { data: artwork });
    assert.equal(work.imageCredit, "Claude Monet. Water Lilies, 1906. The Art Institute of Chicago.");
    assert.equal(
      cite(work, "credit"),
      "Art Institute of Chicago, Chicago, Mr. and Mrs. Martin A. Ryerson Collection, 1933.1157. Claude Monet. Water Lilies, 1906. The Art Institute of Chicago.",
    );
  });
  it("leaves out a missing artist or date, and the caption when there is no image", async () => {
    const bare = await detail("artic", "1", { data: { ...artwork, artist_display: null, date_display: null } });
    assert.equal(bare.imageCredit, "Water Lilies. The Art Institute of Chicago.");
    const none = await detail("artic", "1", { data: { ...artwork, image_id: null } });
    assert.equal(none.imageCredit, undefined);
  });
});

describe("Paris Musées", () => {
  const node = (libre: boolean) => ({
    data: {
      nodeById: {
        entityId: "226737",
        title: "Lavacourt",
        fieldMusee: { entity: { name: "Musée Carnavalet" } },
        fieldVisuels: [
          { entity: { fieldImageLibre: libre, publicUrl: "https://example.org/a.jpg", fieldImageDroits: "CC0 Paris Musées / Carnavalet" } },
        ],
      },
    },
  });
  it("names Paris Musées as the source on a free image", async () => {
    process.env.PARISMUSEES_API_KEY = "test-key-0123456789";
    const work = await detail("parismusees", "226737", node(true));
    assert.equal(work.imageCredit, "Source: Paris Musées, https://www.parismuseescollections.paris.fr/.");
    assert.match(cite(work, "credit"), /^Musée Carnavalet, Paris/);
  });
  it("asks for nothing when no free image is shown", async () => {
    process.env.PARISMUSEES_API_KEY = "test-key-0123456789";
    const work = await detail("parismusees", "226737", node(false));
    assert.equal(work.imageCredit, undefined);
  });
});

describe("Te Papa", () => {
  const object = { id: "1", title: "Cat", caption: "<i>Cat</i>, 1940. Gift of X", hasRepresentation: [{ thumbnailUrl: "https://example.org/t.jpg" }] };
  it("shows the museum's caption with an image, as it asks", async () => {
    process.env.TEPAPA_API_KEY = "test-key-0123456789";
    const work = await detail("tepapa", "1", object);
    assert.equal(work.imageCredit, "Cat , 1940. Gift of X");
  });
  it("adds nothing when there is no image", async () => {
    process.env.TEPAPA_API_KEY = "test-key-0123456789";
    const work = await detail("tepapa", "1", { ...object, hasRepresentation: [] });
    assert.equal(work.imageCredit, undefined);
  });
});
