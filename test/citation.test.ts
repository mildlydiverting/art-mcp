// Citations: a record in, the exact text out. Facts follow live records seen
// on 2026-12-27.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { citationNotes, cite, cslDate, invertedName, toCsl } from "../src/lib/citation.js";
import { rightsFromUri } from "../src/lib/rights.js";
import type { ArtworkDetail } from "../src/types.js";

const TODAY = new Date(2026, 11, 27);

const IRISES: ArtworkDetail = {
  source: "getty",
  id: "c88b3df0-de91-4f5b-a9ef-7b2b9a6d8abb",
  title: "Irises",
  artist: "Vincent van Gogh (Dutch, 1853 - 1890)",
  date: "1889",
  medium: "Oil on canvas",
  museumUrl: "https://www.getty.edu/art/collection/object/103JNH",
  creditLine: "The J. Paul Getty Museum, Los Angeles (90.PA.20)",
  accessionNumber: "90.PA.20",
  licenseName: "No Copyright",
  licenseUrl: "http://creativecommons.org/publicdomain/zero/1.0/",
};
const STYLE_OF: ArtworkDetail = {
  source: "met",
  id: "1",
  title: "Christ and the Woman of Samaria",
  artist: "Style of Rembrandt",
  makers: [{ name: "Style of Rembrandt" }],
  museumUrl: "https://www.metmuseum.org/art/collection/search/1",
  creditLine: "Bequest of Lillian S. Timken, 1959",
  accessionNumber: "60.71.14",
};
const FISH: ArtworkDetail = {
  source: "smk",
  id: "KMS321",
  title: "Still Life [with *Fish*]",
  makers: [{ name: "Abraham van Beijeren", family: "Beijeren", given: "Abraham van" }],
  date: "1635-1690",
  dimensions: "10 × 20 cm",
  medium: "oil on panel",
  museumUrl: "https://open.smk.dk/artwork/image/KMS321",
  licenseName: "CC BY 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
};

describe("tasl: author, date, title, source, licence", () => {
  it("links the source to the item and the licence to its page", () => {
    assert.equal(
      cite(IRISES, "tasl"),
      "Vincent van Gogh (1889) _Irises_ - [J. Paul Getty Museum](https://www.getty.edu/art/collection/object/103JNH), [No Copyright](http://creativecommons.org/publicdomain/zero/1.0/)",
    );
  });
  it("leaves out a missing date and says when rights are not stated", () => {
    assert.equal(
      cite(STYLE_OF, "tasl"),
      "Style of Rembrandt _Christ and the Woman of Samaria_ - [The Metropolitan Museum of Art](https://www.metmuseum.org/art/collection/search/1), Rights not stated",
    );
  });
  it("escapes markdown in titles, brackets in links, and names unknown makers", () => {
    const text = cite({ ...FISH, makers: [], museumUrl: "https://x.test/a_(b)" }, "tasl");
    assert.match(text, /^Unknown \(1635-1690\) _Still Life \\\[with \\\*Fish\\\*\\\]_ - \[SMK, National Gallery of Denmark\]\(https:\/\/x\.test\/a_%28b%29\)/);
  });
  it("drops biography from names but keeps other brackets and attribution", () => {
    const name = (artist: string) => cite({ ...IRISES, artist }, "tasl").split(" (1889)")[0];
    assert.equal(name("Rembrandt (Rembrandt van Rijn)"), "Rembrandt (Rembrandt van Rijn)");
    assert.equal(name("follower of Rembrandt van Rijn (Dutch, 1606–1669)"), "follower of Rembrandt van Rijn");
    assert.equal(name("Rembrandt van Rijn (Dutch, 1606–1669) and Studio"), "Rembrandt van Rijn and Studio");
    assert.equal(name("Stoke-on-Trent Painter (South Italian (Apulian), active 330 - 310 B.C.)"), "Stoke-on-Trent Painter");
    assert.equal(name("John Payne (engraver); Thomas Johnson"), "John Payne, Thomas Johnson");
    assert.equal(name("Unknown maker, British"), "Unknown");
  });
});

describe("credit", () => {
  it("adds the museum and number only when the museum's line lacks them", () => {
    assert.equal(cite(IRISES, "credit"), "The J. Paul Getty Museum, Los Angeles (90.PA.20)");
    assert.equal(
      cite({ ...IRISES, imageCredit: "Digital image courtesy of X." }, "credit"),
      "The J. Paul Getty Museum, Los Angeles (90.PA.20). Digital image courtesy of X.",
    );
    assert.equal(cite(STYLE_OF, "credit"), "The Metropolitan Museum of Art, New York, Bequest of Lillian S. Timken, 1959, 60.71.14");
  });
});

describe("markdown house format", () => {
  it("gives full names, surname first when the museum marks it", () => {
    assert.equal(
      cite(FISH, "markdown", TODAY),
      "Beijeren, Abraham van (1635-1690) _Still Life \\[with \\*Fish\\*\\]_. \\[oil on panel; 10 × 20 cm\\]. SMK, National Gallery of Denmark, Copenhagen. Available at [https://open.smk.dk/artwork/image/KMS321](https://open.smk.dk/artwork/image/KMS321) (Accessed 27 Dec 2026). Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).",
    );
  });
  it("does not say 'licensed under' for a public domain statement", () => {
    assert.match(cite(IRISES, "markdown", TODAY), /Accessed 27 Dec 2026\)\. \[No Copyright\]\(http[^)]+\)\.$/);
  });
});

describe("csl-json and bibtex", () => {
  it("splits a name only when the museum does, and never an attribution", () => {
    assert.deepEqual(toCsl(FISH, TODAY).author, [{ family: "Beijeren", given: "Abraham van" }]);
    assert.deepEqual(toCsl(STYLE_OF, TODAY).author, [{ literal: "Style of Rembrandt" }]);
    assert.deepEqual(invertedName("Gogh, Vincent van"), { family: "Gogh", given: "Vincent van" });
    assert.deepEqual(invertedName("Rembrandt"), {});
  });
  it("keeps the credit and rights in the note", () => {
    assert.equal(toCsl(STYLE_OF, TODAY).note, `Credit: ${cite(STYLE_OF, "credit")}. Rights: not stated`);
  });
  it("reads plain dates and keeps the museum's words for the rest", () => {
    assert.deepEqual(cslDate("1889"), { "date-parts": [[1889]] });
    assert.deepEqual(cslDate("about 1661"), { "date-parts": [[1661]], circa: true });
    assert.deepEqual(cslDate("1520-3"), { "date-parts": [[1520], [1523]] });
    assert.deepEqual(cslDate("1655–60"), { "date-parts": [[1655], [1660]] });
    assert.deepEqual(cslDate("about 490 B.C."), { literal: "about 490 B.C." });
    assert.deepEqual(cslDate("mid-1650s"), { literal: "mid-1650s" });
  });
  it("writes BibTeX with special characters escaped", () => {
    assert.equal(
      cite({ ...FISH, title: "Cod & Chips 50%" }, "bibtex", TODAY),
      [
        "@misc{beijeren1635codchips50,",
        "  author = {Beijeren, Abraham van},",
        "  title = {{Cod \\& Chips 50\\%}},",
        "  year = {1635-1690},",
        "  howpublished = {oil on panel; 10 × 20 cm},",
        "  note = {Credit: SMK, National Gallery of Denmark, Copenhagen. Rights: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)},",
        "  url = {https://open.smk.dk/artwork/image/KMS321},",
        "  urldate = {2026-12-27}",
        "}",
      ].join("\n"),
    );
  });
});

describe("notes", () => {
  it("warns about unsplit names and missing rights, where they matter", () => {
    assert.match(citationNotes(IRISES, "bibtex").join(), /left as they are: Vincent van Gogh/);
    assert.deepEqual(citationNotes(IRISES, "tasl"), []);
    assert.match(citationNotes(STYLE_OF, "tasl").join(), /does not state the image's rights/);
  });
});

describe("rights", () => {
  it("names licences and statements, and passes on what it does not know", () => {
    assert.equal(rightsFromUri("https://creativecommons.org/licenses/by-nc/4.0/").licenseName, "CC BY-NC 4.0");
    assert.equal(rightsFromUri("https://rightsstatements.org/vocab/InC/1.0/").licenseName, "In Copyright");
    assert.equal(rightsFromUri("https://creativecommons.org/publicdomain/mark/1.0/").isPublicDomain, true);
    assert.equal(rightsFromUri("https://x.test/terms").licenseName, "https://x.test/terms");
    assert.deepEqual(rightsFromUri(undefined), {});
  });
});
