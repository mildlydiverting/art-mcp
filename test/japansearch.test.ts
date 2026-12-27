// Japan Search mapping, on a trimmed copy of a live record seen on 2026-12-27.
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cite } from "../src/lib/citation.js";
import { japanSearchProvider } from "../src/providers/japansearch.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const MANGA = {
  title: "北斎漫画",
  titleEn: "Manga of Hokusai",
  contributor: [
    "葛飾北斎筆",
    "By Katsushika Hokusai (1760–1849)",
    "徳川宗敬氏寄贈",
    "Gift of Mr. Tokugawa Muneyoshi",
    "東京国立博物館",
    "Tokyo National Museum",
  ],
  temporal: ["明治11年(1878)", "Dated 1878 (Meiji 11)"],
  description: "<p>『北斎漫画』は、文化９年。<br /></p>",
  provider: "tnm",
  contentsRightsType: "ccby",
  linkUrl: "https://colbase.nich.go.jp/collection_items/tnm/QB-2356",
};

function detail(common: object) {
  globalThis.fetch = (async () => new Response(JSON.stringify({ id: "x", common }))) as typeof fetch;
  return japanSearchProvider.getArtwork("x");
}

describe("Japan Search", () => {
  it("reads a description given as text, and separates maker, donor and museum", async () => {
    const work = await detail(MANGA);
    assert.equal(work.description, "『北斎漫画』は、文化９年。");
    assert.equal(work.artist, "Katsushika Hokusai (1760–1849)");
    assert.equal(work.creditLine, "Gift of Mr. Tokugawa Muneyoshi");
    assert.equal(work.institution, "Tokyo National Museum");
    assert.equal(work.imageCredit, "Retrieved from Japan Search (https://jpsearch.go.jp/).");
    assert.equal(work.title, "Manga of Hokusai");
    assert.equal(work.titleOriginal, "北斎漫画");
    assert.equal(work.language, undefined);
    assert.equal(
      cite(work, "tasl"),
      "Katsushika Hokusai (1878 (Meiji 11)) _Manga of Hokusai_ - [Tokyo National Museum](https://colbase.nich.go.jp/collection_items/tnm/QB-2356), CC BY",
    );
  });
  it("names the database when the record gives one", async () => {
    const work = await detail({ ...MANGA, database: "ColBase" });
    assert.equal(work.imageCredit, "Database: ColBase. Retrieved from Japan Search (https://jpsearch.go.jp/).");
  });
  it("keeps Japanese-only records in Japanese, and shows no provider codes", async () => {
    const work = await detail({
      title: "北斎漫画",
      contributor: ["葛飾北斎(画)", "-"],
      provider: "arc",
      linkUrl: "https://www.dh-jac.net/db1/books/x/",
    });
    assert.equal(work.title, "北斎漫画");
    assert.equal(work.language, "ja");
    assert.equal(work.artist, "葛飾北斎(画)");
    assert.equal(work.creditLine, undefined);
    assert.match(cite(work, "tasl"), /\[dh-jac\.net\]/);
  });
});
