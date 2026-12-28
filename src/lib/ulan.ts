// Getty's Union List of Artist Names (ULAN), read as Linked Art JSON-LD.
// CC0: https://data.getty.edu/vocabularies/docs/
import { getJson } from "./http.js";

const DATA = "https://data.getty.edu/vocab/ulan";

// Getty AAT ids that say what a node in the record is.
const PREFERRED_BIOGRAPHY = "300460396";
const DESCRIPTIVE_NOTE = "300435416";
const NATIONALITY = "300379842";
const PREFERRED_NATIONALITY = "300460428";
const ROLES = "300435108";
const ENGLISH = "300388277";

interface Node {
  id?: string;
  type?: string;
  _label?: string;
  content?: unknown;
  classified_as?: Node[];
  language?: Node[];
  attributed_by?: Node[] | Node;
  assigned?: Node[];
  assigned_property?: string;
  timespan?: { begin_of_the_begin?: string; end_of_the_end?: string };
  took_place_at?: Node[];
}

export interface UlanRecord extends Node {
  born?: Node;
  died?: Node;
  identified_by?: Node[];
  referred_to_by?: Node[];
  subject_of?: Node[];
}

export interface Person {
  name: string;
  ulanId?: string;
  wikidataId?: string;
  relation?: string;
}

export interface LifeEvent {
  date?: string;
  place?: string;
}

export interface UlanArtist {
  name?: string;
  summary?: string;
  biography?: string;
  born?: LifeEvent;
  died?: LifeEvent;
  nationality?: string;
  roles: string[];
  alternativeNames: string[];
  teachers: Person[];
  students: Person[];
  family: Person[];
  patrons: Person[];
  patronOf: Person[];
}

/** Whether a node, or anything it is classified or attributed with, has this AAT id. */
function has(node: Node, aat: string): boolean {
  if (node.id?.endsWith(`/aat/${aat}`)) return true;
  const nested = [node.classified_as, node.assigned, node.attributed_by].flat();
  return nested.some((n) => n !== undefined && has(n, aat));
}

const isType = (node: Node, aat: string) =>
  Boolean(node.classified_as?.some((c) => c.id?.endsWith(`/aat/${aat}`)));

/**
 * ULAN gives a date as a span. A whole year reads as that year, a single day as
 * that day, and anything wider as a range, so no precision is made up.
 */
function spanDate(span: Node["timespan"]): string | undefined {
  const from = span?.begin_of_the_begin?.slice(0, 10);
  const to = span?.end_of_the_end?.slice(0, 10);
  if (!from || !to) return (from ?? to)?.slice(0, 4);
  if (from === to) return from;
  const [y1, y2] = [from.slice(0, -6), to.slice(0, -6)];
  return y1 === y2 ? y1 : `${y1}/${y2}`;
}

function lifeEvent(node: Node | undefined): LifeEvent | undefined {
  if (!node) return undefined;
  const date = spanDate(node.timespan);
  const place = node.took_place_at?.[0]?._label;
  return date || place ? { date, place } : undefined;
}

/**
 * ULAN's relationship codes read "the artist is <relation> the other person":
 * `ulan1102_student_of` names a teacher, `ulan1101_teacher_of` a pupil.
 * Codes 15xx are family and partners.
 */
function relationships(record: UlanRecord) {
  const out = {
    teachers: [] as Person[],
    students: [] as Person[],
    family: [] as Person[],
    patrons: [] as Person[],
    patronOf: [] as Person[],
  };
  for (const a of [record.attributed_by ?? []].flat()) {
    const match = a.assigned_property?.match(/^gvp:ulan(\d{4})_(.+)$/);
    const other = a.assigned?.[0];
    if (!match || !other?._label) continue;
    const [, code, relation] = match;
    const person: Person = { name: other._label, ulanId: other.id?.match(/ulan\/(\d+)$/)?.[1] };

    if (relation === "student_of" || relation === "apprentice_of") out.teachers.push(person);
    else if (relation === "teacher_of" || relation === "apprentice_was") out.students.push(person);
    else if (relation === "patron_was") out.patrons.push(person);
    else if (relation === "patron_of") out.patronOf.push(person);
    else if (code.startsWith("15")) {
      // "parent_of" says what the artist is; flip it to say what the other is.
      // "gandparent" is Getty's own spelling.
      const theirs: Record<string, string> = {
        parent_of: "child",
        child_of: "parent",
        grandparent_of: "grandchild",
        gandparent_of: "grandchild",
        grandchild_of: "grandparent",
        sibling_of: "sibling",
        spouse_of: "spouse",
      };
      out.family.push({ ...person, relation: theirs[relation] ?? `artist is ${relation.replaceAll("_", " ")}` });
    }
  }
  return out;
}

export function parseUlan(record: UlanRecord): UlanArtist {
  const text = (n: Node | undefined) => (typeof n?.content === "string" ? n.content : undefined);
  const names = (record.identified_by ?? []).filter((n) => n.type === "Name");
  const name = text(names.find((n) => has(n, "300404670"))) ?? record._label;
  const notes = (record.subject_of ?? []).filter((n) => isType(n, DESCRIPTIVE_NOTE));
  const classes = record.classified_as ?? [];
  const nationalities = classes.filter((c) => has(c, NATIONALITY) || has(c, PREFERRED_NATIONALITY));

  return {
    name,
    summary: text((record.referred_to_by ?? []).find((n) => isType(n, PREFERRED_BIOGRAPHY))),
    biography: text(notes.find((n) => n.language?.some((l) => l.id?.endsWith(`/aat/${ENGLISH}`))) ?? notes[0]),
    born: lifeEvent(record.born),
    died: lifeEvent(record.died),
    nationality: (nationalities.find((c) => has(c, PREFERRED_NATIONALITY)) ?? nationalities[0])?._label,
    roles: classes.filter((c) => isType(c, ROLES)).flatMap((c) => c._label ?? []),
    alternativeNames: [...new Set(names.flatMap((n) => text(n) ?? []))].filter((n) => n !== name),
    ...relationships(record),
  };
}

export async function fetchUlan(id: string): Promise<UlanArtist> {
  return parseUlan(await getJson<UlanRecord>(`${DATA}/${id}`));
}
