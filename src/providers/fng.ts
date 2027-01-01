import { postJson } from "../lib/http.js";
import type { Artwork, ArtworkDetail, Maker, Provider } from "../types.js";

// Finnish National Gallery (Ateneum, Kiasma, Sinebrychoff, the state art collection
// and the archives). Docs: https://kokoelma.kansallisgalleria.fi/api/swagger/
//
// Search needs a free key. There is no request for one object: the API offers only
// search and a dump of everything (30 MB compressed), so get_artwork reads the
// record kept from the search that found it, and failing that searches for the id.
const HOST = "https://kokoelma.kansallisgalleria.fi";
const SEARCH = `${HOST}/api/v1/search`;
const CC0_URL = "https://creativecommons.org/publicdomain/zero/1.0/";

/** Records kept from earlier searches. One search returns at most 200. */
const REMEMBERED = 1_000;

function apiKey(): string | undefined {
  return process.env.FNG_API_KEY?.trim() || undefined;
}

// --- API shapes (only the parts we read) -------------------------------------

interface Localised {
  fi?: string | null;
  sv?: string | null;
  en?: string | null;
}

interface FngPerson {
  firstName?: string | null;
  familyName?: string | null;
  role?: Localised | null;
  /** "attributed to", "circle", "workshop", "uncertain"… */
  attribution?: Localised | null;
}

interface FngMedia {
  license?: string | null;
  photographer_name?: string | null;
  isRiaDisplayImage?: boolean;
  ordinal?: number | null;
  /** Paths keyed by pixel width. Absent on media that cannot be shown. */
  jpg?: Record<string, string>;
}

export interface FngObject {
  objectId: number;
  inventoryNumber?: string;
  responsibleOrganisation?: string;
  collection?: Localised;
  title?: Localised;
  datePrefix?: Localised;
  yearFrom?: number;
  yearTo?: number;
  people?: FngPerson[];
  materials?: Localised[];
  dimensions?: { measurements?: number[]; unit?: string | null; measureType?: Localised | null }[];
  description?: Localised;
  multimedia?: FngMedia[];
}

// --- Mapping -----------------------------------------------------------------

/** English where the record has it, else Finnish, else Swedish. Empty strings count as missing. */
function pick(text: Localised | null | undefined): { text: string; language: string } | undefined {
  for (const language of ["en", "fi", "sv"] as const) {
    const value = text?.[language]?.trim();
    if (value) return { text: value, language };
  }
  return undefined;
}

const word = (text: Localised | null | undefined) => pick(text)?.text;

/** Roles that name someone shown in, or sent, the thing rather than who made it. */
const NOT_MAKERS = new Set(["subject person", "recipient", "portfolio publisher"]);

/** When one of these is present, the others (printers, crew) are left out. */
const MAIN_ROLES = new Set([
  "artist", "artist group", "author", "sender", "photographer", "inventor", "kuvaaja", "laatija",
]);

/** The museum's attribution words, put before or after the name. */
function qualified(name: string, attribution: string | undefined): string {
  switch (attribution?.toLowerCase()) {
    case undefined:
    case "varma": // certain
    case "tuntematon": // unknown
    case "attribuutio puuttuu": // no attribution recorded
      return name;
    case "circle":
      return `Circle of ${name}`;
    case "studio":
      return `Studio of ${name}`;
    case "workshop":
      return `Workshop of ${name}`;
    case "follower":
      return `Follower of ${name}`;
    case "mukaan":
      return `After ${name}`;
    case "attributed to":
      return `Attributed to ${name}`;
    case "formerly attributed to":
      return `Formerly attributed to ${name}`;
    case "hyvin todennäköisesti":
      return `${name} (very probably)`;
    case "mahdollisesti":
      return `${name} (possibly)`;
    default:
      return `${name} (${attribution!.toLowerCase()})`;
  }
}

function makersOf(o: FngObject): Maker[] {
  const role = (p: FngPerson) => word(p.role)?.toLowerCase() ?? "";
  const people = (o.people ?? []).filter((p) => !NOT_MAKERS.has(role(p)));
  const main = people.filter((p) => MAIN_ROLES.has(role(p)));
  const makers = (main.length ? main : people).flatMap((p): Maker[] => {
    const given = p.firstName?.trim() || undefined;
    const family = p.familyName?.trim() || undefined;
    const plain = [given, family].filter(Boolean).join(" ");
    if (!plain) return [];
    const name = qualified(plain, word(p.attribution));
    // A qualified name stays whole, so "Circle of" survives in every citation.
    return [name === plain && given && family ? { name, family, given } : { name }];
  });
  return makers.filter((m, i) => makers.findIndex((n) => n.name === m.name) === i);
}

function dateOf(o: FngObject): string | undefined {
  const { yearFrom: from, yearTo: to } = o;
  const years = from && to && from !== to ? `${from}–${to}` : String(from || to || "");
  if (!years) return undefined;
  const prefix = word(o.datePrefix);
  return [prefix === "circa" ? "c." : prefix, years].filter(Boolean).join(" ");
}

function mediumOf(o: FngObject): string | undefined {
  return (o.materials ?? []).flatMap((m) => word(m) ?? []).join(", ") || undefined;
}

function dimensionsOf(o: FngObject): string | undefined {
  const parts = (o.dimensions ?? []).flatMap((d) => {
    if (!d.measurements?.length) return [];
    const size = [d.measurements.join(" × "), d.unit].filter(Boolean).join(" ");
    const what = word(d.measureType);
    return [what ? `${what}: ${size}` : size];
  });
  return parts.join("; ") || undefined;
}

/** The image the museum shows first. */
function imageOf(o: FngObject): FngMedia | undefined {
  return (o.multimedia ?? [])
    .filter((m) => m.jpg && Object.keys(m.jpg).length)
    .sort(
      (a, b) =>
        Number(b.isRiaDisplayImage ?? false) - Number(a.isRiaDisplayImage ?? false) ||
        (a.ordinal ?? Infinity) - (b.ordinal ?? Infinity),
    )[0];
}

/** The URL at `wanted` pixels wide, or the widest below it, or the narrowest. */
function sized(media: FngMedia | undefined, wanted: number): string | undefined {
  const widths = Object.keys(media?.jpg ?? {}).map(Number).sort((a, b) => a - b);
  const width = widths.filter((w) => w <= wanted).at(-1) ?? widths[0];
  const path = width === undefined ? undefined : media!.jpg![String(width)];
  return path ? new URL(path, HOST).href : undefined;
}

/**
 * The licence is stated image by image. Every one was CC0 on 2027-01-01, but
 * whatever the record says is passed on, and nothing is assumed when it is silent.
 */
function rightsOf(media: FngMedia | undefined) {
  const stated = media?.license?.trim();
  if (!stated) return {};
  return stated === "CC0"
    ? { licenseName: "CC0 1.0", license: "CC0 1.0 (image)", licenseUrl: CC0_URL }
    : { licenseName: stated, license: stated };
}

/** The museums' English names, from the Finnish the API gives. */
const MUSEUMS: [RegExp, string][] = [
  [/Ateneum/i, "Ateneum Art Museum"],
  [/Kiasma/i, "Museum of Contemporary Art Kiasma"],
  [/Sinebrychoff/i, "Sinebrychoff Art Museum"],
  [/taideteostoimikunta/i, "State Art Deposit Collection"],
  [/Arkisto/i, "Archive Collections"],
];

function museumOf(o: FngObject): string | undefined {
  return MUSEUMS.find(([pattern]) => pattern.test(o.responsibleOrganisation ?? ""))?.[1];
}

function toCompact(o: FngObject): Artwork {
  const image = imageOf(o);
  const title = pick(o.title);
  return {
    source: "fng",
    id: String(o.objectId),
    title: title?.text ?? "Untitled",
    ...(title && title.language !== "en" ? { language: title.language } : {}),
    artist: makersOf(o).map((m) => m.name).join("; ") || undefined,
    date: dateOf(o),
    medium: mediumOf(o),
    imageUrl: sized(image, 1_000),
    thumbnailUrl: sized(image, 500),
    museumUrl: `${HOST}/en/object/${o.objectId}`,
    licenseName: rightsOf(image).licenseName,
  };
}

function toDetail(o: FngObject): ArtworkDetail {
  const image = imageOf(o);
  const photographer = image?.photographer_name?.trim();
  return {
    ...toCompact(o),
    fullImageUrl: sized(image, 4_000),
    dimensions: dimensionsOf(o),
    department: word(o.collection),
    creditLine: ["Finnish National Gallery", museumOf(o)].filter(Boolean).join(" / "),
    // As the museum's own object pages word it.
    imageCredit: image && photographer ? `Photo: Finnish National Gallery / ${photographer}` : undefined,
    accessionNumber: o.inventoryNumber || undefined,
    makers: makersOf(o),
    ...rightsOf(image),
    description: word(o.description),
  };
}

// --- Provider ----------------------------------------------------------------

const seen = new Map<string, FngObject>();

async function find(params: Record<string, unknown>): Promise<FngObject[]> {
  const key = apiKey();
  if (!key) throw new Error("FNG_API_KEY is not set");
  const found = await postJson<FngObject[]>(SEARCH, params, {
    headers: { "x-api-key": key },
    secret: key,
  });
  for (const o of found) {
    seen.delete(String(o.objectId));
    seen.set(String(o.objectId), o);
  }
  for (const id of seen.keys()) {
    if (seen.size <= REMEMBERED) break;
    seen.delete(id);
  }
  return found;
}

export const fngProvider: Provider = {
  id: "fng",
  name: "Finnish National Gallery",

  isAvailable() {
    return apiKey() !== undefined;
  },

  async search(query, limit, { withImages } = {}) {
    const found = await find({ searchTerms: [query], ...(withImages ? { hasImage: true } : {}) });
    return found.slice(0, limit).map(toCompact);
  },

  async getArtwork(id) {
    const wanted = id.trim();
    const match = (o: FngObject) => String(o.objectId) === wanted || o.inventoryNumber === wanted;
    const record = seen.get(wanted) ?? (await find({ searchTerms: [wanted] })).find(match);
    if (!record) {
      throw new Error(
        `No Finnish National Gallery record found for '${id}'. The museum's API cannot fetch one object by id: search for the work first, then ask again.`,
      );
    }
    return toDetail(record);
  },
};
