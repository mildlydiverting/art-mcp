// Citations for an artwork. The house formats (TASL with date, and markdown)
// follow Kim's citation notes; CSL-JSON is the interchange record
// (https://github.com/citation-style-language/schema).
//
// Two rules: never guess rights ("Rights not stated"), and never guess which
// part of a name is the surname. A name is only inverted when the museum gives
// the surname separately.
import type { ArtworkDetail, Maker, Source } from "../types.js";

export const CITATION_STYLES = ["tasl", "credit", "markdown", "bibtex", "csl-json"] as const;
export type CitationStyle = (typeof CITATION_STYLES)[number];

/** Who holds the work, for sources that are one museum. Aggregators say per record. */
const HOLDERS: Partial<Record<Source, { name: string; location: string }>> = {
  met: { name: "The Metropolitan Museum of Art", location: "New York" },
  artic: { name: "Art Institute of Chicago", location: "Chicago" },
  cleveland: { name: "Cleveland Museum of Art", location: "Cleveland" },
  harvard: { name: "Harvard Art Museums", location: "Cambridge, Massachusetts" },
  rijksmuseum: { name: "Rijksmuseum", location: "Amsterdam" },
  nationalgallery: { name: "The National Gallery", location: "London" },
  whitney: { name: "Whitney Museum of American Art", location: "New York" },
  smk: { name: "SMK, National Gallery of Denmark", location: "Copenhagen" },
  risd: { name: "RISD Museum", location: "Providence, Rhode Island" },
  getty: { name: "J. Paul Getty Museum", location: "Los Angeles" },
  vam: { name: "Victoria and Albert Museum", location: "London" },
  tepapa: { name: "Museum of New Zealand Te Papa Tongarewa", location: "Wellington" },
  puam: { name: "Princeton University Art Museum", location: "Princeton, New Jersey" },
  wellcome: { name: "Wellcome Collection", location: "London" },
  "wellcome-library": { name: "Wellcome Collection", location: "London" },
  nasa: { name: "NASA", location: "Washington, DC" },
  fng: { name: "Finnish National Gallery", location: "Helsinki" },
};

// --- Reading the record ------------------------------------------------------

const tidy = (text: string | undefined) => text?.replace(/\s+/g, " ").trim() || undefined;

/** "Gogh, Vincent van" as surname and forenames; anything else is left whole. */
export function invertedName(sortName: string | undefined): Omit<Maker, "name"> {
  const m = tidy(sortName)?.match(/^([^,()\d]+), ([^,()\d]+)$/);
  return m ? { family: m[1], given: m[2] } : {};
}

/** Brackets holding dates, nationality or a role, one level of nesting allowed. */
const BRACKETS = /\s*\((?:[^()]|\([^()]*\))*\)/g;
const isBiography = (text: string) => /\d|,/.test(text) || /^\s*\((?!the )[a-z]/.test(text);

function makersOf(work: ArtworkDetail): Maker[] {
  if (work.makers) return work.makers;
  // Chicago puts nationality and dates on a second line.
  const line = work.artist?.split("\n")[0];
  return (line ?? "")
    .replace(BRACKETS, (b) => (isBiography(b) ? "" : b))
    .split(";")
    .flatMap((part) => tidy(part) ?? [])
    .filter((name) => !/^unknown\b/i.test(name))
    .map((name) => ({ name }));
}

function hostOf(url: string | undefined): string | undefined {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : undefined;
  } catch {
    return undefined;
  }
}

function holderOf(work: ArtworkDetail): { name: string; location?: string } {
  const known = HOLDERS[work.source];
  return {
    name: tidy(work.institution) ?? known?.name ?? hostOf(work.museumUrl) ?? work.source,
    location: tidy(work.institutionLocation) ?? known?.location,
  };
}

// --- Writing markdown --------------------------------------------------------

const escape = (text: string) => text.replace(/([\\[\]_*])/g, "\\$1");

function link(text: string, url: string | undefined): string {
  if (!url) return escape(text);
  return `[${escape(text)}](${url.replace(/[()\s]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)})`;
}

const NOT_STATED = "Rights not stated";

const dated = (work: ArtworkDetail) => (tidy(work.date) ? ` (${tidy(work.date)})` : "");

/** Author (date) Title - Source, Licence. The source links to the item's own page. */
function tasl(work: ArtworkDetail): string {
  const names = makersOf(work).map((m) => m.name).join(", ") || "Unknown";
  const source = link(holderOf(work).name, work.museumUrl);
  const licence = link(work.licenseName ?? NOT_STATED, work.licenseName ? work.licenseUrl : undefined);
  return `${escape(names)}${dated(work)} _${escape(tidy(work.title) ?? "Untitled")}_ - ${source}, ${licence}`;
}

/**
 * The museum's own credit, with its name and object number added if missing,
 * then any wording it asks for when the image is used.
 */
function credit(work: ArtworkDetail): string {
  const { name, location } = holderOf(work);
  const own = tidy(work.creditLine);
  const has = (text: string) => own?.toLowerCase().includes(text.toLowerCase().replace(/^the /, ""));
  const line = [
    has(name) ? undefined : [name, location].filter(Boolean).join(", "),
    own,
    work.accessionNumber && !has(work.accessionNumber) ? work.accessionNumber : undefined,
  ]
    .filter(Boolean)
    .join(", ");
  const image = tidy(work.imageCredit);
  return image ? `${line.replace(/\.$/, "")}. ${image}` : line;
}

const DAY = (date: Date) =>
  `${date.getDate()} ${date.toLocaleString("en-GB", { month: "short" })} ${date.getFullYear()}`;

/** Kim's house format, a mix of APA and Harvard with names in full. */
function markdown(work: ArtworkDetail, today: Date): string {
  const names =
    makersOf(work).map((m) => (m.family && m.given ? `${m.family}, ${m.given}` : m.name)).join("; ") ||
    "Unknown";
  const { name, location } = holderOf(work);
  const physical = [work.medium, work.dimensions].flatMap((v) => tidy(v) ?? []).join("; ");
  const licence = work.licenseName ? link(work.licenseName, work.licenseUrl) : NOT_STATED;
  return [
    `${escape(names)}${dated(work)} _${escape(tidy(work.title) ?? "Untitled")}_.`,
    physical && `\\[${escape(physical)}\\].`,
    `${escape([name, location].filter(Boolean).join(", "))}.`,
    work.museumUrl && `Available at ${link(work.museumUrl, work.museumUrl)} (Accessed ${DAY(today)}).`,
    // "Licensed under" would be wrong for a public domain or copyright statement.
    /^CC BY/i.test(work.licenseName ?? "") ? `Licensed under ${licence}.` : `${licence}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

// --- Machine formats ---------------------------------------------------------

/** A CSL date, or the museum's words when they are not plainly a year or a span. */
export function cslDate(display: string | undefined): object | undefined {
  const text = tidy(display);
  if (!text) return undefined;
  const m = text.match(/^(c\.?|ca\.?|circa|about|around)?\s*(\d{3,4})(?:\s*[-–—]\s*(\d{1,4}))?$/i);
  if (!m) return { literal: text };
  const [, circa, start, end] = m;
  // "1520-3" and "1655–60" leave out the digits they share.
  const full = end && start.slice(0, start.length - end.length) + end;
  if (full && Number(full) < Number(start)) return { literal: text };
  return {
    "date-parts": [[Number(start)], ...(full ? [[Number(full)]] : [])],
    ...(circa ? { circa: true } : {}),
  };
}

/** The credit and rights, which neither machine format has a field for. */
function noteOf(work: ArtworkDetail): string {
  const url = work.licenseName && work.licenseUrl ? ` (${work.licenseUrl})` : "";
  return `Credit: ${credit(work).replace(/\.$/, "")}. Rights: ${work.licenseName ?? "not stated"}${url}`;
}

/** One CSL-JSON item. Every other style can be made from this. */
export function toCsl(work: ArtworkDetail, today: Date): Record<string, unknown> {
  const { name, location } = holderOf(work);
  const entries = {
    id: `${work.source}:${work.id}`,
    type: "graphic",
    title: tidy(work.title),
    author: makersOf(work).map((m) =>
      m.family && m.given ? { family: m.family, given: m.given } : { literal: m.name },
    ),
    issued: cslDate(work.date),
    medium: tidy(work.medium),
    dimensions: tidy(work.dimensions),
    archive: name,
    "archive-place": location,
    archive_location: work.accessionNumber,
    URL: work.museumUrl,
    accessed: { "date-parts": [[today.getFullYear(), today.getMonth() + 1, today.getDate()]] },
    note: noteOf(work),
  };
  return Object.fromEntries(
    Object.entries(entries).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)),
  );
}

const TEX: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};
const tex = (text: string) => text.replace(/[\\{}$&#%_~^]/g, (c) => TEX[c] ?? `\\${c}`);

function bibtex(work: ArtworkDetail, today: Date): string {
  const makers = makersOf(work);
  const slug = (text: string) =>
    text.normalize("NFKD").replace(/[^a-z0-9]/gi, "").toLowerCase();
  const first = makers[0]?.family ?? makers[0]?.name ?? "";
  const year = work.date?.match(/\d{3,4}/)?.[0] ?? "";
  const key = `${slug(first)}${year}${slug(work.title).slice(0, 20)}` || slug(`${work.source}${work.id}`);
  const pad = (n: number) => String(n).padStart(2, "0");
  const fields: [string, string | undefined][] = [
    ["author", makers.map((m) => (m.family && m.given ? tex(`${m.family}, ${m.given}`) : `{${tex(m.name)}}`)).join(" and ")],
    ["title", `{${tex(tidy(work.title) ?? "Untitled")}}`],
    ["year", tex(tidy(work.date) ?? "")],
    ["howpublished", tex([work.medium, work.dimensions].flatMap((v) => tidy(v) ?? []).join("; "))],
    ["note", tex(noteOf(work))],
    ["url", work.museumUrl],
    ["urldate", `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`],
  ];
  const lines = fields.filter(([, v]) => v).map(([k, v]) => `  ${k} = {${v}}`);
  return `@misc{${key},\n${lines.join(",\n")}\n}`;
}

// --- Entry points ------------------------------------------------------------

export function cite(work: ArtworkDetail, style: CitationStyle, today = new Date()): string {
  switch (style) {
    case "tasl":
      return tasl(work);
    case "credit":
      return credit(work);
    case "markdown":
      return markdown(work, today);
    case "bibtex":
      return bibtex(work, today);
    case "csl-json":
      return JSON.stringify([toCsl(work, today)], null, 2);
  }
}

/** What to check by eye before using a citation. */
export function citationNotes(work: ArtworkDetail, style: CitationStyle): string[] {
  const usesSurname = style !== "tasl" && style !== "credit";
  const whole = makersOf(work).filter((m) => !m.family && m.name.includes(" "));
  return [
    usesSurname && whole.length
      ? `This record does not mark the surname, so these names are left as they are: ${whole.map((m) => m.name).join("; ")}.`
      : "",
    style !== "credit" && !work.licenseName
      ? "This record does not state the image's rights. Check the museum's page before reusing it."
      : "",
  ].filter(Boolean);
}
