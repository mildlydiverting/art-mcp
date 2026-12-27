// Getty search over SPARQL, and image sizes. Shapes follow live responses seen
// on 2026-12-27.
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { gettyProvider } from "../src/providers/getty.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const rows = (...bindings: unknown[]) => json({ results: { bindings } });

/** Stand in for Getty's documented data host; anything else is an error. */
function stub(answer: (url: URL, query: string) => Response) {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.host, "data.getty.edu");
    return answer(url, url.searchParams.get("query") ?? "");
  }) as typeof fetch;
}

const IRISES = "c88b3df0-de91-4f5b-a9ef-7b2b9a6d8abb";
const IMAGE = "https://media.getty.edu/iiif/image/abc/full/full/0/default.jpg";

describe("Getty", () => {
  it("searches by SPARQL and asks for images that small originals allow", async () => {
    const o = { value: `https://data.getty.edu/museum/collection/object/${IRISES}` };
    stub((_url, query) =>
      query.includes("E21_Person")
        ? rows()
        : query.includes("GROUP BY")
          ? rows({ o, label: { value: "Irises (90.PA.20)" }, image: { value: IMAGE } })
          : rows({ o }),
    );
    const [work] = await gettyProvider.search("irises", 5);
    assert.equal(work.id, IRISES);
    assert.equal(work.title, "Irises");
    assert.equal(work.imageUrl, "https://media.getty.edu/iiif/image/abc/full/^843,/0/default.jpg");
    assert.equal(work.thumbnailUrl, "https://media.getty.edu/iiif/image/abc/full/^200,/0/default.jpg");
  });

  it("says to try later, and why, when the endpoint fails", async () => {
    stub(() => json({}, 401));
    await assert.rejects(gettyProvider.search("irises", 5), /try again later.*401/);
  });

  it("opens a known work without searching", async () => {
    stub((url) => {
      assert.equal(url.pathname, `/museum/collection/object/${IRISES}`);
      return json({ type: "HumanMadeObject", _label: "Irises (90.PA.20)", representation: [{ id: IMAGE }] });
    });
    const work = await gettyProvider.getArtwork(IRISES);
    assert.equal(work.imageUrl, "https://media.getty.edu/iiif/image/abc/full/^843,/0/default.jpg");
  });
});
