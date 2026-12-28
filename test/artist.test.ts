// get_artist over Wikidata and ULAN. Shapes follow live responses seen on 2026-12-28.
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { getArtist } from "../src/lib/artist.js";
import { parseUlan } from "../src/lib/ulan.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const aat = (id: string) => ({ id: `http://vocab.getty.edu/aat/${id}` });
const rel = (property: string, name: string, id: string) => ({
  assigned_property: `gvp:${property}`,
  assigned: [{ _label: name, id: `http://vocab.getty.edu/ulan/${id}` }],
});
const span = (from: string, to: string) => ({ begin_of_the_begin: `${from}T00:00:00`, end_of_the_end: `${to}T23:59:59` });

const record = {
  _label: "Matisse, Henri",
  born: { timespan: span("1869-01-01", "1869-12-31"), took_place_at: [{ _label: "Le Cateau-Cambrésis" }] },
  identified_by: [
    { type: "Identifier", content: 500017300 },
    { type: "Name", content: "Matisse, Henri", classified_as: [aat("300404670")] },
    { type: "Name", content: "Matiss, Anri" },
  ],
  referred_to_by: [
    { content: "French artist", classified_as: [aat("300080102")] },
    { content: "French painter, 1869-1954", classified_as: [aat("300080102"), aat("300460396")] },
  ],
  subject_of: [{ content: "A note.", classified_as: [aat("300435416")], language: [aat("300388277")] }],
  classified_as: [
    { _label: "painters (artists)", classified_as: [aat("300435108")] },
    { _label: "French (culture or style)", classified_as: [aat("300379842")], attributed_by: [{ assigned: [aat("300460428")] }] },
  ],
  attributed_by: [
    rel("ulan1102_student_of", "Moreau, Gustave", "500115776"),
    rel("ulan1101_teacher_of", "Grant, Duncan", "500022746"),
    rel("ulan1512_parent_of", "Matisse, Pierre", "500322263"),
    rel("ulan1514_gandparent_of", "Matisse, Jackie", "500106150"),
    rel("ulan1202_patron_was", "Stein, Gertrude", "500273319"),
    rel("ulan1305_worked_with", "Bendall, Mildred", "500034046"),
  ],
};

const v = (value: string) => ({ value });
const human = (qid: string, label: string, ulan?: string) => ({
  item: v(`http://www.wikidata.org/entity/${qid}`),
  itemLabel: v(label),
  ...(ulan ? { ulan: v(ulan) } : {}),
});

function stub(people: unknown[], getty: number = 200) {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.host === "data.getty.edu") {
      assert.equal(url.pathname, "/vocab/ulan/500017300");
      return new Response(JSON.stringify(record), { status: getty });
    }
    assert.equal(url.host, "query.wikidata.org");
    const bindings = url.searchParams.get("query")!.includes("?ulan")
      ? people
      : [{ key: v("born"), time: v("1869-12-31T00:00:00Z"), precision: v("11") }];
    return new Response(JSON.stringify({ results: { bindings } }));
  }) as typeof fetch;
}

describe("ULAN records", () => {
  const artist = parseUlan(record);

  it("reads relationships the right way round", () => {
    assert.deepEqual(artist.teachers.map((p) => p.name), ["Moreau, Gustave"]);
    assert.deepEqual(artist.students.map((p) => p.name), ["Grant, Duncan"]);
    assert.deepEqual(artist.patrons.map((p) => p.name), ["Stein, Gertrude"]);
    assert.deepEqual(artist.family.map((p) => `${p.relation}: ${p.name}`), [
      "child: Matisse, Pierre",
      "grandchild: Matisse, Jackie",
    ]);
  });

  it("reads the account of the artist without adding precision", () => {
    assert.equal(artist.summary, "French painter, 1869-1954");
    assert.equal(artist.biography, "A note.");
    assert.equal(artist.born?.date, "1869");
    assert.equal(artist.nationality, "French (culture or style)");
    assert.deepEqual(artist.roles, ["painters (artists)"]);
    assert.deepEqual(artist.alternativeNames, ["Matiss, Anri"]);
  });
});

describe("get_artist", () => {
  it("keeps each source's answer apart", async () => {
    stub([human("Q5589", "Henri Matisse", "500017300")]);
    const result = await getArtist({ name: "Henri Matisse" });
    assert.ok("born" in result);
    assert.equal(result.born?.wikidata?.date, "1869-12-31");
    assert.equal(result.born?.ulan?.date, "1869");
  });

  it("asks rather than guesses between two listed people", async () => {
    stub([human("Q1", "A", "1"), human("Q2", "B", "2")]);
    const result = await getArtist({ name: "A" });
    assert.ok("candidates" in result);
    assert.equal(result.candidates?.length, 2);
  });

  it("shows who else matched when only one is in ULAN", async () => {
    stub([human("Q5589", "Henri Matisse", "500017300"), human("Q2", "Matisse Thybulle")]);
    const result = await getArtist({ name: "Matisse" });
    assert.ok("otherMatches" in result);
    assert.equal(result.otherMatches?.[0].wikidataId, "Q2");
  });

  it("still answers from Wikidata when ULAN fails", async () => {
    stub([human("Q5589", "Henri Matisse", "500017300")], 500);
    const result = await getArtist({ wikidataId: "Q5589" });
    assert.ok("notes" in result);
    assert.match(result.notes![0], /ULAN could not be read/);
  });
});
