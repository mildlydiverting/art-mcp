// "Style of Rembrandt" must never be shown as "Rembrandt". Record shapes follow
// live responses seen on 2026-12-27 (Harvard's follows its API documentation).
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { getProvider } from "../src/providers/index.js";
import type { Source } from "../src/types.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.HARVARD_API_KEY;
});

/** The artist shown for a source's search result, given the museum's response. */
async function artist(source: Source, answer: (url: string) => unknown) {
  globalThis.fetch = (async (url: string) => new Response(JSON.stringify(answer(String(url))))) as typeof fetch;
  const [work] = (await getProvider(source)?.search("rembrandt", 1)) ?? [];
  return work?.artist;
}

describe("attribution wording is kept", () => {
  const met = (fields: object) =>
    artist("met", (url) =>
      url.includes("/search") ? { objectIDs: [1] } : { objectID: 1, title: "t", ...fields },
    );
  it("Met", async () => {
    assert.equal(await met({ artistPrefix: "Style of", artistDisplayName: "Rembrandt", artistSuffix: "" }), "Style of Rembrandt");
    assert.equal(await met({ artistPrefix: "", artistDisplayName: "Rembrandt (Rembrandt van Rijn)", artistSuffix: "" }), "Rembrandt (Rembrandt van Rijn)");
    assert.equal(await met({ artistPrefix: "", artistDisplayName: "" }), undefined);
  });

  const cleveland = (creators: object[]) =>
    artist("cleveland", () => ({ data: [{ id: 1, title: "t", creators }] }));
  it("Cleveland", async () => {
    const rembrandt = "Rembrandt van Rijn (Dutch, 1606–1669)";
    assert.equal(await cleveland([{ qualifier: "follower of", description: rembrandt }]), `follower of ${rembrandt}`);
    assert.equal(await cleveland([{ qualifier: null, description: rembrandt }, { qualifier: "and", description: "Studio" }]), `${rembrandt} and Studio`);
    assert.equal(await cleveland([{ qualifier: null, description: "Etcher" }, { qualifier: "after", description: rembrandt }]), "Etcher");
    assert.equal(await cleveland([]), undefined);
  });

  const vam = (association: string) =>
    artist("vam", () => ({ records: [{ systemNumber: "O1", _primaryMaker: { name: "Rembrandt", association } }] }));
  it("V&A, without turning roles into qualifiers", async () => {
    assert.equal(await vam("copy after"), "copy after Rembrandt");
    assert.equal(await vam("workshop of"), "workshop of Rembrandt");
    assert.equal(await vam("artist"), "Rembrandt");
    assert.equal(await vam("made by"), "Rembrandt");
    assert.equal(await vam(""), "Rembrandt");
  });

  it("Harvard", async () => {
    process.env.HARVARD_API_KEY = "k";
    const people = [{ name: "Peter Paul Rubens", displayname: "After Peter Paul Rubens", role: "Artist after" }];
    assert.equal(await artist("harvard", () => ({ records: [{ objectid: 1, title: "t", people }] })), "After Peter Paul Rubens");
  });
});

describe("Cleveland biography", () => {
  const biography = async (qualifier: string | null) => {
    const creators = [{ qualifier, description: "Rembrandt", biography: "Born in Leiden." }];
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { id: 1, title: "t", creators } }))) as typeof fetch;
    return (await getProvider("cleveland")?.getArtwork("1"))?.artistBiography;
  };
  it("does not limit search to works with images", async () => {
    let asked = "";
    globalThis.fetch = (async (url: string) => {
      asked = String(url);
      return new Response(JSON.stringify({ data: [{ id: 1, title: "t", images: {} }] }));
    }) as typeof fetch;
    const [work] = (await getProvider("cleveland")?.search("picasso", 1)) ?? [];
    assert.doesNotMatch(asked, /has_image/);
    assert.equal(work.imageUrl, undefined);
  });
  it("is given for the artist, not for someone working after them", async () => {
    assert.equal(await biography(null), "Born in Leiden.");
    assert.equal(await biography("follower of"), undefined);
  });
});

describe("Getty dates", () => {
  it("shows years before 1 AD as BC", async () => {
    const o = { value: "https://data.getty.edu/museum/collection/object/b3d19ce7-fcc6-4ea8-a0bc-f39a800e2e8c" };
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ results: { bindings: [{ o, label: { value: "Kylix (82.AE.33.4)" }, date: { value: "-490-01-01T00:00:00" } }] } }))) as typeof fetch;
    const [work] = (await getProvider("getty")?.search("kylix", 1)) ?? [];
    assert.equal(work.date, "490 BC");
  });
});
