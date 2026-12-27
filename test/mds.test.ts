// Museum Data Service mapping, checked against a local stand-in for the API.
// Record shapes follow live responses saved on 2026-12-08.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const VAM_PID = "b18725e2-1c5f-31f9-8a01-4b61940143fd";
const PAGE_PID = "21afd1be-5d69-3a28-8d35-641d1bec6f4a";
const FILE_PID = "11111111-1111-1111-1111-111111111111";
const MISSING = "00000000-0000-0000-0000-000000000000";
const VAM = "https://framemark.vam.ac.uk/collections/2025PE6737";

const u = (type: string, value: string, units?: unknown[]) => ({ type: `spectrum/${type}`, value, units });

const record = (pid: string, museum: string, units: unknown[], extra = {}) => ({
  "@admin": { uid: pid, data_source: { organisation: museum } },
  summary: {
    pid: [pid],
    title: ["Teapot and cover"],
    data_use_licence: ["CC BY-NC"],
    licence_url: ["https://creativecommons.org/licenses/by-nc/4.0/"],
    images_potentially_available: ["public"],
    ...extra,
  },
  "@document": { units },
});

const RECORDS: Record<string, unknown> = {
  [VAM_PID]: record(
    VAM_PID,
    "Victoria and Albert Museum",
    [
      u("object_production_organisation", "Josiah Wedgwood and Sons"),
      u("object_production_date", "20th century"),
      u("material", "Jasperware"),
      u("technique", "moulding"),
      u("dimension", "Height", [u("dimension_value", "140"), u("dimension_measurement_unit", "mm")]),
      u("dimension", "Width", [u("dimension_value", "teapot"), u("dimension_measurement_unit", "mm")]),
      u("current_reproduction_location", `${VAM}/full/!100,100/0/default.jpg`),
      u("text", "https://collections.vam.ac.uk/item/O1816694/", [u("text_reason", "Collections online record")]),
    ],
    { credit_line: ["Presented by Art Fund"] },
  ),
  // A reproduction location that is a web page, not an image.
  [PAGE_PID]: record(PAGE_PID, "Clifton Suspension Bridge Museum", [
    u("object_production_person", "unknown"),
    u("current_reproduction_location", "http://archives.cliftonbridge.org.uk/teapot"),
  ]),
  [FILE_PID]: record(FILE_PID, "Small Museum", [
    u("current_reproduction_location", "http://127.0.0.1/secret.jpg"),
    u("current_reproduction_location", "https://images.example.org/a/teapot.JPG"),
  ]),
};

let lastUrl: URL | undefined;
let lastAuth: string | undefined;

const server = createServer((req, res) => {
  lastUrl = new URL(req.url ?? "/", "http://local");
  lastAuth = req.headers.authorization;
  res.setHeader("Content-Type", "application/json");
  if (lastUrl.pathname === "/api/v2/get") {
    const found = RECORDS[lastUrl.searchParams.get("pid") ?? ""];
    res.statusCode = found ? 200 : 404;
    res.end(JSON.stringify(found ?? { errors: [] }));
    return;
  }
  if (lastUrl.searchParams.get("q") === "nothing") {
    res.end(JSON.stringify({ found: false }));
    return;
  }
  res.end(
    JSON.stringify({
      data: [
        { summary: { pid: [VAM_PID], object_name: ["teapot"], object_production_person: ["unknown"] } },
        { summary: { title: ["No id"] } },
      ],
    }),
  );
});

let mod: typeof import("../src/providers/mds.js");
const realFetch = globalThis.fetch;
const realKey = process.env.MUSEUMDATASERVICE_API_KEY;

before(async () => {
  process.env.MUSEUMDATASERVICE_API_KEY = "test-token";
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  globalThis.fetch = (input, init) =>
    realFetch(String(input).replace("https://api.museumdata.uk", local), init);
  mod = await import("../src/providers/mds.js");
});
after(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.MUSEUMDATASERVICE_API_KEY;
  else process.env.MUSEUMDATASERVICE_API_KEY = realKey;
  server.close();
});
beforeEach(() => {
  lastUrl = undefined;
});

describe("MDS search", () => {
  it("sends the token as a bearer header, never in the URL", async () => {
    await mod.mdsProvider.search("teapot", 7);
    assert.equal(lastAuth, "Bearer test-token");
    assert.equal(lastUrl?.search, "?q=teapot&size=7");
  });

  it("drops operators but keeps phrases and hyphenated names", async () => {
    await mod.mdsProvider.search('-Jean-Baptiste (teapot)* "blue jug"', 5);
    assert.equal(lastUrl?.searchParams.get("q"), 'Jean-Baptiste teapot "blue jug"');
  });

  it("maps a summary, falling back to the object name for a title", async () => {
    const [work, ...rest] = await mod.mdsProvider.search("teapot", 5);
    assert.equal(work.title, "teapot");
    assert.equal(work.artist, undefined);
    assert.equal(work.museumUrl, `https://museumdata.uk/objects/${VAM_PID}`);
    assert.equal(rest.length, 0);
  });

  it("returns an empty list when nothing matches", async () => {
    assert.deepEqual(await mod.mdsProvider.search("nothing", 5), []);
  });
});

describe("MDS detail", () => {
  it("maps a full record, asking the V&A for larger images", async () => {
    const d = await mod.mdsProvider.getArtwork(VAM_PID);
    assert.equal(d.artist, "Josiah Wedgwood and Sons");
    assert.equal(d.medium, "Jasperware; moulding");
    assert.equal(d.dimensions, "Height 140 mm");
    assert.equal(d.imageUrl, `${VAM}/full/843,/0/default.jpg`);
    assert.equal(d.thumbnailUrl, `${VAM}/full/200,/0/default.jpg`);
    assert.equal(d.museumUrl, "https://collections.vam.ac.uk/item/O1816694/");
    assert.equal(d.department, "Victoria and Albert Museum");
  });

  it("credits both the museum and MDS, and limits the licence to the data", async () => {
    const d = await mod.mdsProvider.getArtwork(VAM_PID);
    assert.equal(
      d.creditLine,
      `Presented by Art Fund. Data courtesy of Victoria and Albert Museum via museumdata.uk (https://museumdata.uk/objects/${VAM_PID}). Record data licensed under CC BY-NC`,
    );
    assert.match(d.license ?? "", /^Record data: CC BY-NC \(https:.*Image rights: not stated/);
    assert.equal(d.isPublicDomain, undefined);
  });

  it("does not treat a web page as an image", async () => {
    const d = await mod.mdsProvider.getArtwork(PAGE_PID);
    assert.equal(d.imageUrl, undefined);
    assert.equal(d.artist, undefined);
  });

  it("skips local addresses and accepts an image file", async () => {
    const d = await mod.mdsProvider.getArtwork(`https://museumdata.uk/objects/${FILE_PID}`);
    assert.equal(d.id, FILE_PID);
    assert.equal(d.imageUrl, "https://images.example.org/a/teapot.JPG");
  });

  it("reports a missing or malformed id plainly", async () => {
    await assert.rejects(mod.mdsProvider.getArtwork(MISSING), /No Museum Data Service record/);
    await assert.rejects(mod.mdsProvider.getArtwork("teapot"), /No Museum Data Service record/);
  });
});
