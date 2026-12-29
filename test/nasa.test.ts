// NASA Image and Video Library mapping. Records follow live responses seen on
// 2026-12-28, with descriptions shortened.
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cite } from "../src/lib/citation.js";
import { nasaProvider } from "../src/providers/nasa.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const link = (id: string, size: string, rel: string, width?: number, ext = "jpg") => ({
  href: `https://images-assets.nasa.gov/image/${id}/${id}~${size}.${ext}`,
  rel,
  render: "image",
  width,
});

const HOKUSAI = {
  data: [
    {
      nasa_id: "PIA13133",
      title: "Hokusai Paints a Wave of Rays",
      description: "Rays of the crater Hokusai &amp; others, on Mercury.",
      media_type: "image",
      date_created: "2010-05-11T21:30:26Z",
      center: "JPL",
      secondary_creator: "NASA/Johns Hopkins University Applied Physics Laboratory/Carnegie Institution of Washington",
    },
  ],
  links: [
    link("PIA13133", "medium", "alternate", 1280),
    link("PIA13133", "small", "alternate", 640),
    link("PIA13133", "thumb", "preview", 640),
    link("PIA13133", "large", "alternate", 1920),
    link("PIA13133", "orig", "canonical", 4893),
  ],
};
const only = (fields: object, links: object[] | null = []) => ({ data: [{ nasa_id: "X1", title: "t", ...fields }], links });

let asked: URL;
function answer(...items: object[]) {
  globalThis.fetch = (async (url: string) => {
    asked = new URL(String(url));
    return new Response(JSON.stringify({ collection: { items } }));
  }) as typeof fetch;
}
const detail = (fields: object, links?: object[] | null) => {
  answer(only(fields, links));
  return nasaProvider.getArtwork("X1");
};

describe("NASA search", () => {
  it("asks for pictures only when images are wanted", async () => {
    answer(HOKUSAI);
    await nasaProvider.search("hokusai", 5);
    assert.equal(asked.searchParams.get("media_type"), null);
    assert.equal(asked.searchParams.get("page_size"), "5");
    await nasaProvider.search("hokusai", 5, { withImages: true });
    assert.equal(asked.searchParams.get("media_type"), "image");
  });

  it("gives a viewable size, not the original", async () => {
    answer(HOKUSAI);
    const [work] = await nasaProvider.search("hokusai", 5);
    assert.match(work.imageUrl ?? "", /~medium\.jpg$/);
    assert.match(work.thumbnailUrl ?? "", /~thumb\.jpg$/);
    assert.equal(work.date, "2010-05-11");
    assert.equal(work.museumUrl, "https://images.nasa.gov/details/PIA13133");
  });

  it("returns sound with no image, labelled as audio", async () => {
    answer(only({ media_type: "audio" }, null));
    const [work] = await nasaProvider.search("moon", 5);
    assert.equal(work.medium, "Audio");
    assert.equal(work.imageUrl, undefined);
  });
});

describe("NASA detail", () => {
  it("keeps the original apart and never downloads a TIFF to view", async () => {
    const work = await detail({}, [link("X1", "thumb", "preview", 639), link("X1", "orig", "canonical", 900, "tif")]);
    assert.match(work.imageUrl ?? "", /~thumb\.jpg$/);
    assert.match(work.fullImageUrl ?? "", /~orig\.tif$/);
  });

  it("states NASA's general position without calling anything public domain", async () => {
    const work = await detail({ photographer: "NASA/Bill Ingalls" });
    assert.equal(work.licenseName, "NASA media usage guidelines");
    assert.equal(work.isPublicDomain, undefined);
    assert.match(cite(work, "credit"), /^NASA\/Bill Ingalls, X1/);
  });

  it("names NASA in the credit when the record does not", async () => {
    assert.match(cite(await detail({ photographer: "Emmett Given" }), "credit"), /^NASA, Washington, DC, Emmett Given, X1/);
  });

  it("passes on a copyright notice from the credit", async () => {
    const work = await detail({ secondary_creator: "Copyright: Copyright: ESA/Rosetta/Philae/CIVA" });
    assert.equal(work.artist, "ESA/Rosetta/Philae/CIVA");
    assert.equal(work.licenseName, "Third-party copyright notice in record");
    assert.match(work.license ?? "", /ESA\/Rosetta\/Philae\/CIVA/);
  });

  it("passes on a copyright notice from the description", async () => {
    const work = await detail({ description: "Life on Mars. NOTE; for government educational use only - copyright held by Carter Emmart" });
    assert.match(work.license ?? "", /copyright held by Carter Emmart/);
    const free = await detail({ description: "PHOTOGRAPH IS A GOVERNMENT PUBLICATION - NOT SUBJECT TO COPYRIGHT." });
    assert.equal(free.licenseName, "NASA media usage guidelines");
  });

  it("does not give an upload date as the date of the work", async () => {
    const id = "GSFC_20171208_Archive_e001955";
    answer(only({ nasa_id: id, date_created: "2017-12-08T00:00:00Z" }));
    assert.equal((await nasaProvider.getArtwork(id)).date, undefined);
  });

  it("strips HTML and Goddard's closing links from the description", async () => {
    const work = await detail({
      description: 'It&#039;s &quot;like a doughnut&quot;.  <b><a href="http://x" rel="nofollow">NASA image use policy.</a></b>  <b>Follow us on Twitter</b>',
    });
    assert.equal(work.description, 'It\'s "like a doughnut".');
  });

  it("says when nothing has that id", async () => {
    answer();
    await assert.rejects(nasaProvider.getArtwork("nope"), /No NASA item found/);
  });
});
