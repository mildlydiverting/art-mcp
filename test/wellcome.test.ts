// Wellcome Collection mapping, checked against a local stand-in for the API.
// Record shapes follow live responses seen on 2026-11-26.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const PDM = {
  id: "pdm",
  label: "Public Domain Mark",
  url: "https://creativecommons.org/share-your-work/public-domain/pdm/",
};
const CC_BY_NC = {
  id: "cc-by-nc",
  label: "Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)",
  url: "https://creativecommons.org/licenses/by-nc/4.0/",
};

const open = (status = "open") => [{ status: { id: status } }];

/** A print with an open IIIF image. */
const PRINT = {
  id: "t2wgxnxy",
  title: "John Gerard: portrait and botanical motifs. Line engraving by J. Payne, 1633.",
  description: "<p>Top, God represented by the Tetragrammaton.</p>",
  lettering: "The herball or generall historie of plantes.",
  physicalDescription: "1 print",
  referenceNumber: "3488i",
  workType: { id: "k", label: "Pictures" },
  thumbnail: { url: "https://iiif.wellcomecollection.org/image/V0002221/full/300,/0/default.jpg" },
  contributors: [{ agent: { label: "John Payne" }, roles: [{ label: "engraver" }] }],
  production: [{ dates: [{ label: "1633" }], places: [{ label: "England" }] }],
  genres: [{ label: "Line engravings" }, { label: "Pictures" }],
  items: [
    {
      locations: [
        { type: "PhysicalLocation", locationType: { id: "closed-stores" } },
        {
          type: "DigitalLocation",
          locationType: { id: "iiif-image" },
          url: "https://iiif.wellcomecollection.org/image/V0002221/info.json",
          credit: "Wellcome Collection",
          license: PDM,
          accessConditions: open(),
        },
      ],
    },
  ],
};

/** A film: a IIIF manifest, no image service, a non-commercial licence and an advisory. */
const FILM = {
  id: "yshg9v96",
  title: "Plastic surgery in wartime.",
  workType: { id: "g", label: "Videos" },
  contributors: [{ agent: { label: "Harold Gillies" }, roles: [] }],
  production: [{ dates: [{ label: "1941" }] }],
  notes: [{ noteType: { id: "credits" }, contents: ["Produced by the Ministry of Information."] }],
  items: [
    {
      locations: [
        {
          type: "DigitalLocation",
          locationType: { id: "iiif-presentation" },
          url: "https://iiif.wellcomecollection.org/presentation/v2/b32718172",
          license: CC_BY_NC,
          accessConditions: open("open-with-advisory"),
        },
      ],
    },
  ],
};

/** An image that needs a reader's login. */
const RESTRICTED = {
  ...PRINT,
  id: "restrict1",
  items: [
    {
      locations: [
        { ...PRINT.items[0].locations[1], accessConditions: open("restricted") },
      ],
    },
  ],
};

const WORKS: Record<string, unknown> = {
  [PRINT.id]: PRINT,
  [FILM.id]: FILM,
  [RESTRICTED.id]: RESTRICTED,
};

let lastUrl: URL | undefined;
let requests = 0;

const server = createServer((req, res) => {
  requests++;
  lastUrl = new URL(req.url ?? "/", "http://local");
  res.setHeader("Content-Type", "application/json");
  const id = lastUrl.pathname.match(/\/works\/([^/]+)$/)?.[1];
  if (id) {
    const work = WORKS[id];
    res.statusCode = work ? 200 : 404;
    res.end(JSON.stringify(work ?? { errorType: "http", httpStatus: 404 }));
    return;
  }
  res.end(JSON.stringify({ results: [PRINT, FILM] }));
});

let mod: typeof import("../src/providers/wellcome.js");
const realFetch = globalThis.fetch;

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  globalThis.fetch = (input, init) =>
    realFetch(String(input).replace("https://api.wellcomecollection.org", local), init);
  mod = await import("../src/providers/wellcome.js");
});
after(() => {
  globalThis.fetch = realFetch;
  server.close();
});
beforeEach(() => {
  lastUrl = undefined;
  requests = 0;
});

describe("Wellcome search", () => {
  it("asks only for the formats each source covers", async () => {
    await mod.wellcomeProvider.search("surgery", 5);
    const look = lastUrl?.searchParams.get("workType")?.split(",") ?? [];
    assert.ok(look.includes("k") && look.includes("l") && look.includes("g"));
    assert.ok(!look.includes("a") && !look.includes("h"));

    await mod.wellcomeLibraryProvider.search("surgery", 5);
    const lib = lastUrl?.searchParams.get("workType")?.split(",") ?? [];
    assert.ok(lib.includes("a") && lib.includes("h"));
    assert.ok(!lib.includes("k"));
    assert.equal(lastUrl?.searchParams.get("pageSize"), "5");
  });

  it("keeps the library out of 'all' searches", () => {
    assert.equal(mod.wellcomeLibraryProvider.onlyWhenNamed, true);
    assert.equal(mod.wellcomeProvider.onlyWhenNamed, undefined);
  });

  it("maps a compact record with sized images", async () => {
    const [print, film] = await mod.wellcomeProvider.search("x", 5);
    assert.equal(print.source, "wellcome");
    assert.equal(print.artist, "John Payne (engraver)");
    assert.equal(print.date, "1633");
    assert.equal(
      print.imageUrl,
      "https://iiif.wellcomecollection.org/image/V0002221/full/843,/0/default.jpg",
    );
    assert.equal(print.museumUrl, "https://wellcomecollection.org/works/t2wgxnxy");
    // A film has no image service, so no image, but is still returned.
    assert.equal(film.title, "Plastic surgery in wartime.");
    assert.equal(film.imageUrl, undefined);
  });
});

describe("Wellcome detail", () => {
  it("carries licence, URL and credit line", async () => {
    const d = await mod.wellcomeProvider.getArtwork("t2wgxnxy");
    assert.equal(
      d.license,
      "Public Domain Mark, https://creativecommons.org/share-your-work/public-domain/pdm/",
    );
    assert.equal(d.isPublicDomain, true);
    assert.equal(d.creditLine, "Source: Wellcome Collection, 3488i");
    assert.equal(d.medium, "Line engravings");
    assert.equal(d.department, "Pictures");
    assert.equal(d.originPlace, "England");
    assert.equal(
      d.fullImageUrl,
      "https://iiif.wellcomecollection.org/image/V0002221/full/full/0/default.jpg",
    );
    assert.match(d.description ?? "", /^Top, God represented/);
    assert.match(d.description ?? "", /Lettering: The herball/);
  });

  it("keeps non-commercial material and flags advisories", async () => {
    const d = await mod.wellcomeProvider.getArtwork("yshg9v96");
    assert.equal(
      d.license,
      "Attribution-NonCommercial 4.0 International (CC BY-NC 4.0), https://creativecommons.org/licenses/by-nc/4.0/",
    );
    assert.equal(d.isPublicDomain, undefined);
    assert.equal(d.creditLine, "Source: Wellcome Collection");
    assert.match(d.description ?? "", /^Content advisory:/);
    assert.match(d.description ?? "", /Credits: Produced by the Ministry/);
  });

  it("gives no image URLs for items that need a login", async () => {
    const d = await mod.wellcomeProvider.getArtwork("restrict1");
    assert.equal(d.imageUrl, undefined);
    assert.equal(d.thumbnailUrl, undefined);
    assert.equal(d.fullImageUrl, undefined);
    assert.ok(d.license, "the licence is still reported");
  });

  it("rejects a malformed id without a request", async () => {
    await assert.rejects(mod.wellcomeProvider.getArtwork("../etc"), /not a Wellcome work id/);
    assert.equal(requests, 0);
  });
});
