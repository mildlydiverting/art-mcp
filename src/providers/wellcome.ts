import { FULL_WIDTH, iiifImageUrl } from "../lib/iiif.js";
import { getJson } from "../lib/http.js";
import type { Artwork, ArtworkDetail, Provider } from "../types.js";

// Wellcome Collection, London: a museum and library of health and the human
// condition. Open Catalogue API, no key (https://developers.wellcomecollection.org).
// Metadata Wellcome created is CC0; rights for each image or recording are set
// per digital location and reported as Wellcome states them.
//
// The catalogue is about 70% books and archives, so two sources share this code
// and split it by `workType`. `wellcome` covers what can be looked at or played:
// pictures, photographs, ephemera, manuscripts, film, audio, objects, maps.
// `wellcome-library` covers books, journals and archives, and is searched only
// when named, so they never crowd out the rest.
//
// Wellcome's own museum objects are mostly on long-term loan to the Science
// Museum (since 1976), so `3-D Objects` here is a small set.
const BASE = "https://api.wellcomecollection.org/catalogue/v2/works";
const SITE = "https://wellcomecollection.org/works";

/** Longest description to return. */
const DESCRIPTION_LIMIT = 2_000;

/** What a search or a detail fetch needs beyond the default fields. */
const SEARCH_INCLUDE = "items,production,contributors,genres";
const DETAIL_INCLUDE = "items,production,contributors,genres,notes";

/**
 * Wellcome's format ids (`workType.id`). Labels as of November 2026; a format
 * added later belongs to neither list until it is added here.
 */
const LOOK_AND_LISTEN = [
  "k", // Pictures
  "q", // Digital Images
  "l", // Ephemera
  "b", // Manuscripts
  "g", // Videos
  "n", // Film
  "i", // Audio
  "r", // 3-D Objects
  "e", // Maps
  "c", // Music
];
const LIBRARY = [
  "a", // Books
  "v", // E-books
  "d", // Journals
  "j", // E-journals
  "h", // Archives and manuscripts
  "hdig", // Born-digital archives
  "w", // Student dissertations
  "m", // CD-Roms
];

/**
 * Access statuses under which Wellcome shows a digital item to anyone. Others
 * (restricted, closed, permission required) need a reader's login, so the
 * image URL would fail.
 */
const OPEN_STATUSES = new Set(["open", "open-with-advisory"]);
const ADVISORY = "open-with-advisory";

// --- API shapes (only the parts we read) -------------------------------------

interface Labelled {
  id?: string;
  label?: string;
}

interface License extends Labelled {
  url?: string;
}

interface AccessCondition {
  status?: Labelled;
}

interface Location {
  type?: string;
  locationType?: Labelled;
  url?: string;
  credit?: string;
  license?: License;
  accessConditions?: AccessCondition[];
}

interface Work {
  id: string;
  title?: string;
  description?: string;
  lettering?: string;
  physicalDescription?: string;
  referenceNumber?: string;
  workType?: Labelled;
  thumbnail?: { url?: string };
  contributors?: {
    agent?: { label?: string };
    roles?: { label?: string }[];
  }[];
  production?: {
    dates?: { label?: string }[];
    places?: { label?: string }[];
  }[];
  items?: { locations?: Location[] }[];
  genres?: { label?: string }[];
  notes?: { noteType?: Labelled; contents?: string[] }[];
}

interface SearchResponse {
  results?: Work[];
}

// --- Mapping -----------------------------------------------------------------

function clean(value: string | undefined): string | undefined {
  const text = value?.replace(/\s+/g, " ").trim();
  return text || undefined;
}

function stripHtml(value: string | undefined): string | undefined {
  return clean(value?.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " "));
}

function digitalLocations(work: Work): Location[] {
  return (work.items ?? [])
    .flatMap((item) => item.locations ?? [])
    .filter((loc) => loc.type === "DigitalLocation" && loc.url);
}

/**
 * The location that carries the rights for what can be seen or played: the
 * IIIF image if there is one, otherwise the IIIF manifest (film, audio, books).
 */
function rightsLocation(work: Work): Location | undefined {
  const digital = digitalLocations(work);
  return (
    digital.find((l) => l.locationType?.id === "iiif-image") ??
    digital.find((l) => l.locationType?.id === "iiif-presentation") ??
    digital[0]
  );
}

function accessStatus(loc: Location | undefined): string | undefined {
  return loc?.accessConditions?.find((c) => c.status?.id)?.status?.id;
}

function isViewable(loc: Location | undefined): boolean {
  const status = accessStatus(loc);
  // No access condition means Wellcome sets no restriction.
  return status === undefined || OPEN_STATUSES.has(status);
}

/** IIIF image service base, from an `.../info.json` URL. */
function imageBase(work: Work): string | undefined {
  const loc = digitalLocations(work).find(
    (l) => l.locationType?.id === "iiif-image",
  );
  if (!loc || !isViewable(loc)) return undefined;
  return loc.url?.replace(/\/info\.json$/, "");
}

function imagesOf(work: Work): Pick<Artwork, "imageUrl" | "thumbnailUrl"> {
  const base = imageBase(work);
  const viewable = isViewable(rightsLocation(work));
  return {
    ...(base ? { imageUrl: iiifImageUrl(base, FULL_WIDTH) } : {}),
    // Wellcome's own thumbnail (300px for pictures; a cover or first frame for
    // books and film). Kept as given: some come from a fixed-size service.
    ...(viewable && work.thumbnail?.url
      ? { thumbnailUrl: work.thumbnail.url }
      : {}),
  };
}

/** "John Payne (engraver); Thomas Johnson". */
function artistOf(work: Work): string | undefined {
  const names = (work.contributors ?? [])
    .map((c) => {
      const name = clean(c.agent?.label);
      if (!name) return undefined;
      const roles = (c.roles ?? [])
        .map((r) => clean(r.label))
        .filter((r): r is string => Boolean(r));
      return roles.length ? `${name} (${roles.join(", ")})` : name;
    })
    .filter((n): n is string => Boolean(n));
  return names.length ? names.join("; ") : undefined;
}

function dateOf(work: Work): string | undefined {
  for (const p of work.production ?? []) {
    const label = p.dates?.map((d) => clean(d.label)).find(Boolean);
    if (label) return label;
  }
  return undefined;
}

function placeOf(work: Work): string | undefined {
  const places = (work.production ?? [])
    .flatMap((p) => p.places ?? [])
    .map((p) => clean(p.label))
    .filter((p): p is string => Boolean(p));
  return places.length ? [...new Set(places)].join("; ") : undefined;
}

function toCompact(work: Work, source: Provider["id"]): Artwork {
  return {
    source,
    id: work.id,
    title: clean(work.title) ?? "Untitled",
    artist: artistOf(work),
    date: dateOf(work),
    medium: mediumOf(work),
    ...imagesOf(work),
    museumUrl: `${SITE}/${encodeURIComponent(work.id)}`,
    licenseName: licenseNameOf(rightsLocation(work)),
  };
}

/** "Attribution 4.0 International (CC BY 4.0)" -> "CC BY 4.0". */
function licenseNameOf(loc: Location | undefined): string | undefined {
  const label = clean(loc?.license?.label);
  return label?.match(/\((CC[^)]+)\)/)?.[1] ?? label;
}

/**
 * The licence as Wellcome states it, with its URL, e.g.
 * "Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/".
 */
function licenseOf(loc: Location | undefined): string | undefined {
  const label = clean(loc?.license?.label);
  if (!label) return undefined;
  const url = clean(loc?.license?.url);
  return url ? `${label}, ${url}` : label;
}

/**
 * Genres name the kind of thing ("Line engravings", "Posters"), which is the
 * nearest Wellcome has to a medium. The one that repeats the format is dropped.
 */
function mediumOf(work: Work): string | undefined {
  const format = work.workType?.label?.toLowerCase();
  const genres = (work.genres ?? [])
    .map((g) => clean(g.label))
    .filter((g): g is string => Boolean(g) && g!.toLowerCase() !== format);
  return genres.length ? [...new Set(genres)].join("; ") : undefined;
}

function descriptionOf(work: Work, loc: Location | undefined): string | undefined {
  const parts: string[] = [];
  if (accessStatus(loc) === ADVISORY) {
    parts.push(
      "Content advisory: Wellcome Collection marks this item 'Open with advisory'.",
    );
  }
  const description = stripHtml(work.description);
  if (description) parts.push(description);
  const lettering = clean(work.lettering);
  if (lettering) parts.push(`Lettering: ${lettering}`);
  const credits = work.notes
    ?.filter((n) => n.noteType?.id === "credits")
    .flatMap((n) => n.contents ?? [])
    .map(clean)
    .filter(Boolean);
  if (credits?.length) parts.push(`Credits: ${credits.join("; ")}`);
  const text = parts.join("\n\n");
  if (!text) return undefined;
  return text.length > DESCRIPTION_LIMIT
    ? `${text.slice(0, DESCRIPTION_LIMIT).trimEnd()}…`
    : text;
}

function toDetail(work: Work, source: Provider["id"]): ArtworkDetail {
  const loc = rightsLocation(work);
  const base = imageBase(work);
  const licenseId = loc?.license?.id;
  return {
    ...toCompact(work, source),
    ...(base ? { fullImageUrl: `${base}/full/full/0/default.jpg` } : {}),
    // A cataloguer's physical description: extent, technique and size together,
    // e.g. "1 print : line engraving ; platemark 30 x 20 cm".
    dimensions: clean(work.physicalDescription),
    // The format ("Pictures", "Ephemera", "Film"), the nearest thing Wellcome
    // has to a department.
    department: clean(work.workType?.label),
    originPlace: placeOf(work),
    // Wellcome asks for "Source: Wellcome Collection" when its material is reused.
    creditLine: loc
      ? `Source: ${clean(loc.credit) ?? "Wellcome Collection"}${
          work.referenceNumber ? `, ${work.referenceNumber}` : ""
        }`
      : undefined,
    // Only stated outright by the Public Domain Mark.
    ...(licenseId === "pdm" ? { isPublicDomain: true } : {}),
    license: licenseOf(loc),
    licenseUrl: clean(loc?.license?.url),
    accessionNumber: clean(work.referenceNumber),
    description: descriptionOf(work, loc),
  };
}

// --- Provider ----------------------------------------------------------------

function makeProvider(
  sourceId: "wellcome" | "wellcome-library",
  name: string,
  workTypes: string[],
  onlyWhenNamed: boolean,
): Provider {
  return {
    id: sourceId,
    name,
    ...(onlyWhenNamed ? { onlyWhenNamed } : {}),

    isAvailable() {
      return true;
    },

    async search(query, limit) {
      const params = new URLSearchParams({
        query,
        workType: workTypes.join(","),
        pageSize: String(Math.min(limit, 100)),
        include: SEARCH_INCLUDE,
      });
      const res = await getJson<SearchResponse>(`${BASE}?${params}`);
      return (res.results ?? [])
        .filter((w) => w.id)
        .slice(0, limit)
        .map((w) => toCompact(w, sourceId));
    },

    async getArtwork(id) {
      const workId = id.trim();
      if (!/^[a-z0-9]+$/i.test(workId)) {
        throw new Error(`'${id}' is not a Wellcome work id (e.g. 't2wgxnxy').`);
      }
      const params = new URLSearchParams({ include: DETAIL_INCLUDE });
      const work = await getJson<Work>(
        `${BASE}/${encodeURIComponent(workId)}?${params}`,
      );
      if (!work?.id) throw new Error(`No Wellcome work found for '${id}'.`);
      return toDetail(work, sourceId);
    },
  };
}

export const wellcomeProvider = makeProvider(
  "wellcome",
  "Wellcome Collection",
  LOOK_AND_LISTEN,
  false,
);

export const wellcomeLibraryProvider = makeProvider(
  "wellcome-library",
  "Wellcome Collection, books and archives",
  LIBRARY,
  true,
);
