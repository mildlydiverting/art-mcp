// Artist lookup: Wikidata to settle who is meant and for the plain facts, ULAN
// for the art-historical account. The two are kept apart, so that where they
// disagree the reader sees both.
import { getJson } from "./http.js";
import { fetchUlan, type LifeEvent, type Person, type UlanArtist } from "./ulan.js";

const SPARQL = "https://query.wikidata.org/sparql";
const LANGUAGES = "en,mul,fr,de,es,it,nl,pt,ja,zh";
const ALTERNATIVE_NAMES = 10;

interface Value {
  value: string;
}
type Row = Record<string, Value | undefined>;

export interface ArtistQuery {
  name?: string;
  wikidataId?: string;
  ulanId?: string;
}

export interface Candidate {
  name: string;
  description?: string;
  born?: string;
  died?: string;
  wikidataId: string;
  ulanId?: string;
}

async function runQuery(query: string): Promise<Row[]> {
  const res = await getJson<{ results?: { bindings?: Row[] } }>(
    `${SPARQL}?query=${encodeURIComponent(query)}`,
    { headers: { Accept: "application/sparql-results+json" }, timeoutMs: 45_000 },
  );
  return res.results?.bindings ?? [];
}

const literal = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n\t]/g, " ");
const tail = (uri: string | undefined) => uri?.match(/(Q\d+)$/)?.[1];
const labels = `SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANGUAGES}". }`;

/** The people a query could mean. Only humans, so paintings and films drop out. */
export async function findCandidates({ name, wikidataId, ulanId }: ArtistQuery): Promise<Candidate[]> {
  let match: string;
  if (wikidataId) match = `BIND(wd:${wikidataId} AS ?item)`;
  else if (ulanId) match = `?item wdt:P245 "${ulanId}" .`;
  else {
    match = `SERVICE wikibase:mwapi {
      bd:serviceParam wikibase:api "EntitySearch" .
      bd:serviceParam wikibase:endpoint "www.wikidata.org" .
      bd:serviceParam mwapi:search "${literal(name ?? "")}" .
      bd:serviceParam mwapi:language "en" .
      ?item wikibase:apiOutputItem mwapi:item .
      ?rank wikibase:apiOrdinal true .
    }`;
  }
  const byName = !wikidataId && !ulanId;
  const rows = await runQuery(`
SELECT ?item ?itemLabel ?itemDescription ?ulan ?born ?died ${byName ? "?rank" : ""} WHERE {
  ${match}
  ?item wdt:P31 wd:Q5 .
  OPTIONAL { ?item wdt:P245 ?ulan . }
  OPTIONAL { ?item wdt:P569 ?born . }
  OPTIONAL { ?item wdt:P570 ?died . }
  ${labels}
} ${byName ? "ORDER BY ?rank" : ""} LIMIT 50`);

  const found = new Map<string, Candidate>();
  for (const r of rows) {
    const id = tail(r.item?.value);
    if (!id || found.has(id)) continue;
    found.set(id, {
      name: r.itemLabel?.value ?? id,
      description: r.itemDescription?.value,
      born: r.born?.value.match(/^-?\d{4}/)?.[0],
      died: r.died?.value.match(/^-?\d{4}/)?.[0],
      wikidataId: id,
      ulanId: r.ulan?.value,
    });
  }
  return [...found.values()];
}

/** Cut a Wikidata time to the precision it was recorded with. */
function preciseDate(value: string | undefined, precision: number): string | undefined {
  const m = value?.match(/^(-?)(\d+)-(\d\d)-(\d\d)/);
  if (!m) return undefined;
  const [, sign, y, month, day] = m;
  const year = `${sign}${y}`;
  if (precision >= 11) return `${year}-${month}-${day}`;
  if (precision === 10) return `${year}-${month}`;
  if (precision === 9) return year;
  if (precision === 8) return `${year.slice(0, -1)}0s`;
  return `about ${year}`;
}

const PROPERTIES: Record<string, string> = {
  P19: "birthPlace",
  P20: "deathPlace",
  P27: "citizenship",
  P106: "occupation",
  P135: "movement",
  P1066: "teacher",
  P802: "student",
  P22: "father",
  P25: "mother",
  P26: "spouse",
  P451: "unmarried partner",
  P3373: "sibling",
  P40: "child",
};
const FAMILY = ["father", "mother", "spouse", "unmarried partner", "sibling", "child", "relative"];

function factsQuery(id: string): string {
  const values = Object.entries(PROPERTIES)
    .map(([p, key]) => `(wdt:${p} "${key}")`)
    .join(" ");
  const time = (p: string, key: string) => `{
    wd:${id} p:${p} ?statement . ?statement a wikibase:BestRank ; psv:${p} ?node .
    ?node wikibase:timeValue ?time ; wikibase:timePrecision ?precision .
    BIND("${key}" AS ?key)
  }`;
  return `
SELECT ?key ?value ?valueLabel ?kinLabel ?time ?precision WHERE {
  {
    VALUES (?property ?key) { ${values} }
    wd:${id} ?property ?value .
  } UNION {
    wd:${id} p:P1038 ?s . ?s ps:P1038 ?value .
    OPTIONAL { ?s pq:P1039 ?kin . }
    BIND("relative" AS ?key)
  } UNION ${time("P569", "born")} UNION ${time("P570", "died")}
  ${labels}
} LIMIT 500`;
}

export async function fetchWikidataFacts(id: string) {
  const rows = await runQuery(factsQuery(id));
  const of = (key: string) => rows.filter((r) => r.key?.value === key);
  const words = (key: string) => [...new Set(of(key).flatMap((r) => r.valueLabel?.value ?? []))];
  const people = (key: string, relation?: (r: Row) => string): Person[] =>
    of(key).flatMap((r) =>
      r.valueLabel
        ? [{ name: r.valueLabel.value, wikidataId: tail(r.value?.value), ...(relation ? { relation: relation(r) } : {}) }]
        : [],
    );
  const event = (when: string, where: string): LifeEvent | undefined => {
    const t = of(when)[0];
    const date = preciseDate(t?.time?.value, Number(t?.precision?.value));
    const place = words(where)[0];
    return date || place ? { date, place } : undefined;
  };

  return {
    born: event("born", "birthPlace"),
    died: event("died", "deathPlace"),
    citizenship: words("citizenship"),
    occupations: words("occupation"),
    movements: words("movement"),
    teachers: people("teacher"),
    students: people("student"),
    family: FAMILY.flatMap((key) => people(key, (r) => r.kinLabel?.value ?? key)),
  };
}

/** Both sources' answers for one field, leaving out a source with nothing. */
function both<T>(wikidata: T | undefined, ulan: T | undefined) {
  const given = (v: T | undefined) => v !== undefined && !(Array.isArray(v) && v.length === 0);
  if (!given(wikidata) && !given(ulan)) return undefined;
  return { ...(given(wikidata) ? { wikidata } : {}), ...(given(ulan) ? { ulan } : {}) };
}

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * One artist, or the candidates to choose from. A name is settled only when one
 * person matches, or only one of the matches is in ULAN: never by guessing.
 */
export async function getArtist(query: ArtistQuery) {
  const notes: string[] = [];
  let candidates: Candidate[] = [];
  try {
    candidates = await findCandidates(query);
  } catch (err) {
    if (!query.ulanId) throw err;
    notes.push(`Wikidata could not be reached: ${reason(err)}`);
  }

  const listed = candidates.filter((c) => c.ulanId);
  const person = candidates.length === 1 ? candidates[0] : listed.length === 1 ? listed[0] : undefined;
  if (!person && candidates.length > 1) {
    return {
      message: "Several people match. Ask which is meant, then call again with a wikidataId.",
      candidates: candidates.slice(0, 10),
    };
  }
  const ulanId = query.ulanId ?? person?.ulanId;
  if (!person && !ulanId) throw new Error("No person found. Check the spelling, or give the full name.");

  const [facts, record] = await Promise.all([
    person
      ? fetchWikidataFacts(person.wikidataId).catch((err) => void notes.push(`Wikidata details failed: ${reason(err)}`))
      : undefined,
    ulanId
      ? fetchUlan(ulanId).catch((err) => void notes.push(`ULAN could not be read: ${reason(err)}`))
      : void notes.push("Wikidata gives no ULAN record for this person."),
  ]);
  const w = facts || undefined;
  const u: UlanArtist | undefined = record || undefined;
  if (!person && !u) throw new Error(notes.join(" "));

  // Say who else matched, so a wrong choice can be seen and put right.
  const others = candidates.filter((c) => c !== person).slice(0, 5);

  return {
    name: person?.name ?? u?.name,
    ids: { wikidata: person?.wikidataId, ulan: ulanId },
    summary: u?.summary ? { value: u.summary, source: "ulan" } : person?.description ? { value: person.description, source: "wikidata" } : undefined,
    biography: u?.biography ? { value: u.biography, source: "ulan" } : undefined,
    born: both(w?.born, u?.born),
    died: both(w?.died, u?.died),
    nationality: both<string | string[]>(w?.citizenship, u?.nationality),
    roles: both(w?.occupations, u?.roles),
    movements: w?.movements.length ? { value: w.movements, source: "wikidata" } : undefined,
    teachers: both(w?.teachers, u?.teachers),
    students: both(w?.students, u?.students),
    family: both(w?.family, u?.family),
    patrons: u?.patrons.length ? { value: u.patrons, source: "ulan" } : undefined,
    patronOf: u?.patronOf.length ? { value: u.patronOf, source: "ulan" } : undefined,
    alternativeNames: u?.alternativeNames.slice(0, ALTERNATIVE_NAMES),
    links: [
      person && `https://www.wikidata.org/wiki/${person.wikidataId}`,
      u && `http://vocab.getty.edu/page/ulan/${ulanId}`,
    ].filter(Boolean),
    ...(person && others.length ? { otherMatches: others } : {}),
    ...(notes.length ? { notes } : {}),
  };
}
