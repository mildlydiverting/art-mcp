// Princeton University Art Museum mapping, checked against a local stand-in for
// the API. Record shapes follow the museum's published docs (puam-api-docs) and
// the live responses seen on 2026-12-01.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const IIIF = "https://media.artmuseum.princeton.edu/iiif/3/collection";
const PAGE = "https://artmuseum.princeton.edu/art/collections/objects";

const DANCERS = {
  type: "artobject",
  objectid: 9449,
  objectnumber: "x1954-13",
  displaytitle: "Dancers",
  displaymaker: "Edgar Degas, 1834–1917; born and died Paris, France",
  displaydate: "ca. 1899",
  department: "Prints and Drawings",
  classification: "Drawings",
  medium: "Pastel with charcoal",
  dimensions: "58.8 x 46.3 cm (23 1/8 x 18 1/4 in.)",
  creditline: "Bequest of Henry K. Dick, Class of 1909",
  creditlinerepro: "",
  restrictions: null,
  nowebuse: "False",
  hasimage: "true",
  geography: [],
  displayculture: null,
  primaryimage: [`${IIIF}/x1954-13`],
  media: [
    { id: 1, uri: `${IIIF}/x1954-13`, isprimary: 1, restrictions: null },
    { id: 2, uri: `${IIIF}/x1954-13_DET1`, isprimary: 0, restrictions: null },
  ],
  texts: [
    { texttype: "Online", textpurpose: "Handbook Entry", textentryhtml: "<p>Degas&nbsp;drew <em>dancers</em> &amp; more.</p>" },
    { texttype: "Online", textpurpose: "Provenance", textentryhtml: "<p>Henry K. Dick.</p>" },
  ],
};

const NO_WEB_USE = { ...DANCERS, objectid: 2, objectnumber: "y1-2", nowebuse: "True" };
const RESTRICTED_MEDIA = {
  ...DANCERS,
  objectid: 3,
  objectnumber: "y1-3",
  media: [{ id: 9, uri: `${IIIF}/y1-3`, isprimary: 1, restrictions: "Copyright" }],
};
// Like object 16508: a copyright statement, "Restricted" on the record, and an
// image id that is an inventory number rather than the object number.
const RESTRICTED_RECORD = {
  ...DANCERS,
  objectid: 6,
  objectnumber: "x1986-68",
  creditlinerepro: "© Estate of Todd Walker",
  restrictions: "Restricted",
  primaryimage: [`${IIIF}/INV10309`],
  media: [{ id: 7, uri: `${IIIF}/INV10309`, isprimary: 1, restrictions: "Restricted" }],
};
const NO_IMAGE = { ...DANCERS, objectid: 4, objectnumber: "y1-4", hasimage: "false", primaryimage: [] };
const WITH_REPRO = { ...DANCERS, objectid: 5, objectnumber: "y1-5", creditlinerepro: "© Estate of the artist" };

const OBJECTS: Record<string, unknown> = Object.fromEntries(
  [DANCERS, NO_WEB_USE, RESTRICTED_MEDIA, RESTRICTED_RECORD, NO_IMAGE, WITH_REPRO].map((o) => [String(o.objectid), o]),
);

const TOMBSTONE = {
  objectid: 9449,
  objectnumber: "x1954-13",
  displaytitle: "Dancers",
  displaymaker: DANCERS.displaymaker,
  displaydate: "ca. 1899",
  primaryimage: DANCERS.primaryimage,
};

let lastUrl: URL | undefined;

const server = createServer((req, res) => {
  lastUrl = new URL(req.url ?? "/", "http://local");
  res.setHeader("Content-Type", "application/json");
  const id = lastUrl.pathname.match(/^\/objects\/(\d+)$/)?.[1];
  if (id) {
    const o = OBJECTS[id];
    res.statusCode = o ? 200 : 404;
    res.end(JSON.stringify(o ?? { error: "not found" }));
    return;
  }
  const q = lastUrl.searchParams.get("q");
  // A phrase search for an object number finds that object; anything else
  // returns the Dancers tombstone and one hit with no id at all.
  const hits = q === '"x1954-13"' ? [{ _id: "9449", _source: TOMBSTONE }] : q === '"nope-1"' ? [] : [
    { _id: "9449", _source: TOMBSTONE },
    { _source: { displaytitle: "No id" } },
  ];
  res.end(JSON.stringify({ hits: { total: hits.length, hits } }));
});

let mod: typeof import("../src/providers/puam.js");
const realFetch = globalThis.fetch;

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  globalThis.fetch = (input, init) =>
    realFetch(String(input).replace("https://data.artmuseum.princeton.edu", local), init);
  mod = await import("../src/providers/puam.js");
});
after(() => {
  globalThis.fetch = realFetch;
  server.close();
});
beforeEach(() => {
  lastUrl = undefined;
});

describe("PUAM search", () => {
  it("asks for artobjects at the requested size", async () => {
    await mod.puamProvider.search("degas", 7);
    assert.equal(lastUrl?.pathname, "/search");
    assert.equal(lastUrl?.searchParams.get("type"), "artobjects");
    assert.equal(lastUrl?.searchParams.get("size"), "7");
    assert.equal(lastUrl?.searchParams.get("q"), "degas");
  });

  it("turns query-syntax characters into spaces", async () => {
    await mod.puamProvider.search('unit:(Degas) / "dancers"', 5);
    assert.equal(lastUrl?.searchParams.get("q"), "unit Degas dancers");
  });

  it("returns nothing, without a request, for a query of only punctuation", async () => {
    assert.deepEqual(await mod.puamProvider.search("(:)", 5), []);
    assert.equal(lastUrl, undefined);
  });

  it("maps a compact record with a thumbnail but no full image", async () => {
    const [work, ...rest] = await mod.puamProvider.search("degas", 5);
    assert.equal(work.source, "puam");
    assert.equal(work.id, "9449");
    assert.equal(work.title, "Dancers");
    assert.equal(work.artist, "Edgar Degas, 1834–1917; born and died Paris, France");
    assert.equal(work.date, "ca. 1899");
    assert.equal(work.thumbnailUrl, `${IIIF}/x1954-13/full/!200,200/0/default.jpg`);
    assert.equal(work.imageUrl, undefined);
    assert.equal(work.museumUrl, `${PAGE}/9449`);
    // A hit with no id cannot be fetched later, so it is dropped.
    assert.equal(rest.length, 0);
  });
});

describe("PUAM detail", () => {
  it("maps a full record with sized images and the credit line", async () => {
    const d = await mod.puamProvider.getArtwork("9449");
    assert.equal(d.imageUrl, `${IIIF}/x1954-13/full/max/0/default.jpg`);
    assert.equal(d.thumbnailUrl, `${IIIF}/x1954-13/full/!200,200/0/default.jpg`);
    assert.equal(d.fullImageUrl, undefined);
    assert.equal(d.medium, "Pastel with charcoal");
    assert.equal(d.department, "Prints and Drawings");
    assert.equal(d.creditLine, "Bequest of Henry K. Dick, Class of 1909");
    assert.equal(d.imageCredit, "Image courtesy of the Princeton University Art Museum.");
    assert.equal(d.originPlace, undefined);
    assert.equal(d.culture, undefined);
  });

  it("states no licence it cannot back up", async () => {
    const d = await mod.puamProvider.getArtwork("9449");
    assert.equal(d.isPublicDomain, undefined);
    assert.match(d.license ?? "", /^Not stated per object/);
    assert.match(d.license ?? "", /artmuseum\.princeton\.edu\/collections\/image-use-and-access/);
  });

  it("uses interpretive text, cleaned, and leaves provenance out", async () => {
    const d = await mod.puamProvider.getArtwork("9449");
    assert.equal(d.description, "Degas drew dancers & more.");
  });

  it("adds the reproduction credit to the credit line", async () => {
    const d = await mod.puamProvider.getArtwork("5");
    assert.equal(
      d.creditLine,
      "Bequest of Henry K. Dick, Class of 1909 — © Estate of the artist",
    );
  });

  it("withholds every image when the museum marks no web use", async () => {
    const d = await mod.puamProvider.getArtwork("2");
    assert.equal(d.imageCredit, undefined);
    assert.equal(d.imageUrl, undefined);
    assert.equal(d.thumbnailUrl, undefined);
    assert.equal(d.fullImageUrl, undefined);
  });

  it("withholds the image when the primary media is restricted", async () => {
    const d = await mod.puamProvider.getArtwork("3");
    assert.equal(d.imageUrl, undefined);
    assert.equal(d.thumbnailUrl, undefined);
  });

  it("withholds the image when the record itself is restricted", async () => {
    const d = await mod.puamProvider.getArtwork("6");
    assert.equal(d.imageUrl, undefined);
    assert.equal(d.thumbnailUrl, undefined);
    assert.equal(d.creditLine, "Bequest of Henry K. Dick, Class of 1909 — © Estate of Todd Walker");
    assert.equal(d.museumUrl, `${PAGE}/6`);
  });

  it("gives no image URLs when the record has no image", async () => {
    const d = await mod.puamProvider.getArtwork("4");
    assert.equal(d.imageUrl, undefined);
    assert.equal(d.thumbnailUrl, undefined);
  });

  it("finds an object by object number", async () => {
    const d = await mod.puamProvider.getArtwork("X1954-13");
    assert.equal(d.id, "9449");
    assert.equal(d.title, "Dancers");
  });

  it("says plainly when nothing is found", async () => {
    await assert.rejects(mod.puamProvider.getArtwork("999999"), /No Princeton University Art Museum object found/);
    await assert.rejects(mod.puamProvider.getArtwork("nope-1"), /No Princeton University Art Museum object found/);
  });
});
