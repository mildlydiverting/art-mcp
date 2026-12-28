import { getJson, HttpError } from "../lib/http.js";
import { THUMB_WIDTH } from "../lib/iiif.js";
import type { Artwork, ArtworkDetail, Provider } from "../types.js";

// Princeton University Art Museum. Open JSON API, no key (the docs say that
// "may change in future versions"): https://github.com/Princeton-University-Art-Museum/puam-api-docs
// Search is Elasticsearch behind `/search`; its `artobjects` hits are
// "tombstone" records, so a detail fetch is a second request to `/objects/{id}`.
// Images are IIIF Image API 3 (level 2). Each object also has a Presentation 3
// manifest at `/iiif/objects/{id}`, but the record already carries what we need.
const BASE = "https://data.artmuseum.princeton.edu";
const SITE = "https://artmuseum.princeton.edu";

/**
 * The API has no rights field. The museum's own pages say public-domain works
 * may be downloaded freely and works under copyright need permission, but the
 * API does not say which is which, so point at that statement rather than guess.
 */
const LICENSE =
  "Not stated per object. Rights are held by the museum or the copyright owner; see https://artmuseum.princeton.edu/collections/image-use-and-access";

/** Longest description to return. */
const DESCRIPTION_LIMIT = 2_000;

// --- API shapes (only the parts we read) -------------------------------------

interface PuamMedia {
  uri?: string;
  isprimary?: number | boolean;
  restrictions?: string | null;
}

interface PuamText {
  texttype?: string;
  textpurpose?: string;
  textentryhtml?: string;
}

/** The tombstone fields a search hit carries. */
interface PuamTombstone {
  objectid?: number | string;
  objectnumber?: string;
  displaytitle?: string;
  displaymaker?: string;
  displaydate?: string;
  medium?: string;
  dimensions?: string;
  creditline?: string;
  primaryimage?: string[];
}

interface PuamObject extends PuamTombstone {
  department?: string;
  classification?: string;
  /** Documented as a string, an array in live records. */
  geography?: string | string[] | null;
  displayculture?: string | null;
  creditlinerepro?: string | null;
  restrictions?: string | null;
  /** The string "True" or "False". */
  nowebuse?: string | boolean | null;
  /** The string "true" or "false". */
  hasimage?: string | boolean | null;
  media?: PuamMedia[];
  texts?: PuamText[];
}

interface SearchResponse {
  hits?: { hits?: { _id?: string; _source?: PuamTombstone }[] };
}

// --- Mapping -----------------------------------------------------------------

const clean = (v: string | null | undefined): string | undefined => {
  const t = v?.replace(/\s+/g, " ").trim();
  return t ? t : undefined;
};

const isTrue = (v: unknown): boolean => String(v).toLowerCase() === "true";

function stripHtml(value: string | undefined): string | undefined {
  return clean(
    value
      ?.replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;|&rsquo;/g, "'"),
  );
}

/**
 * IIIF Image API 3 URL for a base such as `.../iiif/3/collection/INV10309`.
 * The image id is an inventory number, not the object number, so always build
 * from the record's own `primaryimage`.
 */
function iiif(base: string, size: string): string {
  return `${base.replace(/\/$/, "")}/full/${size}/0/default.jpg`;
}

/**
 * A thumbnail that fits a square, the form the museum's own manifests use
 * (`!350,350`). Never larger than the source, so no `^` is needed.
 */
const fit = (px: number) => `!${px},${px}`;

function toCompact(t: PuamTombstone, id: string): Artwork {
  const base = t.primaryimage?.[0];
  return {
    source: "puam",
    id,
    title: clean(t.displaytitle) ?? "Untitled",
    artist: clean(t.displaymaker),
    date: clean(t.displaydate),
    medium: clean(t.medium),
    // Search hits do not say whether the museum withholds web use of an
    // image, so only a thumbnail is offered here. Detail applies the check.
    thumbnailUrl: base ? iiif(base, fit(THUMB_WIDTH)) : undefined,
    museumUrl: `${SITE}/art/collections/objects/${id}`,
  };
}

/**
 * Images are shown only when the record has one and the museum has not marked
 * it for no web use or restricted it.
 */
function imageBase(o: PuamObject): string | undefined {
  if (o.hasimage != null && !isTrue(o.hasimage)) return undefined;
  if (isTrue(o.nowebuse) || clean(o.restrictions)) return undefined;
  const primary = o.media?.find((m) => m.isprimary === 1 || m.isprimary === true);
  if (clean(primary?.restrictions)) return undefined;
  return o.primaryimage?.[0] ?? primary?.uri;
}

function descriptionOf(texts: PuamText[] | undefined): string | undefined {
  // Provenance is a separate field in other sources; here it would swamp the
  // interpretive text, so leave it out.
  const parts = (texts ?? [])
    .filter((t) => t.texttype === "Online" && t.textpurpose !== "Provenance")
    .map((t) => stripHtml(t.textentryhtml))
    .filter((t): t is string => Boolean(t));
  const text = parts.join("\n\n");
  if (!text) return undefined;
  return text.length > DESCRIPTION_LIMIT ? `${text.slice(0, DESCRIPTION_LIMIT)}…` : text;
}

function toDetail(o: PuamObject): ArtworkDetail {
  const id = String(o.objectid ?? "");
  const compact = toCompact(o, id);
  const base = imageBase(o);
  const place = Array.isArray(o.geography) ? o.geography.join(", ") : o.geography;
  return {
    ...compact,
    // Withheld images lose the thumbnail too.
    thumbnailUrl: base ? compact.thumbnailUrl ?? iiif(base, fit(THUMB_WIDTH)) : undefined,
    // `max` is the size the museum's own manifests use for the image; the one
    // record checked (16508) came to 698 x 843 pixels. No separate original is
    // offered, so there is no fullImageUrl.
    imageUrl: base ? iiif(base, "max") : undefined,
    dimensions: clean(o.dimensions),
    department: clean(o.department),
    culture: clean(o.displayculture),
    originPlace: clean(place),
    creditLine: [clean(o.creditline), clean(o.creditlinerepro)].filter(Boolean).join(" — ") || undefined,
    license: LICENSE,
    // https://artmuseum.princeton.edu/collections/image-use-and-access
    imageCredit: base ? "Image courtesy of the Princeton University Art Museum." : undefined,
    accessionNumber: clean(o.objectnumber),
    // "Edgar Degas, 1834–1917; born and died Paris, France"
    makers: compact.artist && !/^unknown/i.test(compact.artist)
      ? [{ name: compact.artist.replace(/,?\s*(?:born|active|ca?\.)?\s*\d{3,4}.*$/, "").replace(/;.*$/, "") }]
      : [],
    description: descriptionOf(o.texts),
  };
}

// --- Lookups -----------------------------------------------------------------

/**
 * The search box takes Lucene query syntax, where a stray `:` or `(` is an
 * error. Free text has no use for the operators, so turn them into spaces.
 */
function plainQuery(query: string): string {
  return query.replace(/[+\-=&|><!(){}[\]^"~*?:\\/]/g, " ").replace(/\s+/g, " ").trim();
}

async function searchHits(q: string, size: number): Promise<{ _id?: string; _source?: PuamTombstone }[]> {
  const params = new URLSearchParams({ q, type: "artobjects", size: String(size) });
  const res = await getJson<SearchResponse>(`${BASE}/search?${params}`);
  return res.hits?.hits ?? [];
}

/** Resolve an object number such as `x1954-13` to the numeric object id. */
async function idForObjectNumber(number: string): Promise<string | undefined> {
  const phrase = `"${number.replace(/["\\]/g, " ").trim()}"`;
  const hits = await searchHits(phrase, 10);
  const hit = hits.find(
    (h) => h._source?.objectnumber?.toLowerCase() === number.toLowerCase(),
  );
  const id = hit?._source?.objectid ?? hit?._id;
  return id == null ? undefined : String(id);
}

export const puamProvider: Provider = {
  id: "puam",
  name: "Princeton University Art Museum",

  isAvailable() {
    return true;
  },

  async search(query, limit) {
    const q = plainQuery(query);
    if (!q) return [];
    const hits = await searchHits(q, limit);
    return hits.flatMap((h) => {
      const t = h._source;
      const id = t?.objectid ?? h._id;
      return t && id != null ? [toCompact(t, String(id))] : [];
    });
  },

  async getArtwork(id) {
    const wanted = id.trim();
    const objectId = /^\d+$/.test(wanted) ? wanted : await idForObjectNumber(wanted);
    if (!objectId) {
      throw new Error(
        `No Princeton University Art Museum object found for '${id}'. Use the numeric id from search results or an object number such as x1954-13.`,
      );
    }
    try {
      return toDetail(await getJson<PuamObject>(`${BASE}/objects/${objectId}`));
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) {
        throw new Error(`No Princeton University Art Museum object found for '${id}'.`);
      }
      throw err;
    }
  },
};
