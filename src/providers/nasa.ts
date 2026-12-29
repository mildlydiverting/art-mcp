import { getJson } from "../lib/http.js";
import type { Artwork, ArtworkDetail, Provider } from "../types.js";

// NASA Image and Video Library: photographs, artist's concepts, films and sound
// from every NASA centre. Open, no key (not the api.nasa.gov service, which has one).
// Docs: https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf
//
// Not an art collection, but a good one for unexpected finds: craters on Mercury
// are named after artists, so "Hokusai" finds one.
const BASE = "https://images-api.nasa.gov";
const PAGE = "https://images.nasa.gov/details";
const GUIDELINES = "https://www.nasa.gov/nasa-brand-center/images-and-media/";

/** Largest page the API gives by default; no maximum is documented. */
const MAX_PAGE = 100;

/** Widest image to view. NASA offers fixed sizes, not any width: 640, 1280, 1920. */
const VIEW_WIDTH = 1_280;

const DESCRIPTION_LIMIT = 2_000;

// --- API shapes (only the parts we read) -------------------------------------

interface NasaData {
  nasa_id?: string;
  title?: string;
  description?: string;
  /** "image", "video" or "audio". */
  media_type?: string;
  date_created?: string;
  /** The centre that published it: "JPL", "GSFC". */
  center?: string;
  photographer?: string;
  /** Usually an organisation, and sometimes a copyright notice. */
  secondary_creator?: string;
}

interface NasaLink {
  href?: string;
  /** "preview" (thumbnail), "alternate" (sized) or "canonical" (the original). */
  rel?: string;
  render?: string;
  width?: number;
}

interface NasaItem {
  data?: NasaData[];
  links?: NasaLink[] | null;
}

interface SearchResponse {
  collection?: { items?: NasaItem[] };
}

// --- Mapping -----------------------------------------------------------------

/** Descriptions mix plain text with HTML links and entities. */
function plain(html: string | undefined): string | undefined {
  return (
    html
      ?.replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;|&apos;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&amp;/gi, "&")
      .replace(/\s+/g, " ")
      .trim() || undefined
  );
}

const COPYRIGHT = /copyright|©/i;

/** "Copyright: ESA/Rosetta" -> "ESA/Rosetta". */
const withoutNotice = (credit: string) =>
  credit.replace(/^(?:(?:copyright|©)[\s:]*)+/i, "").trim();

/** Photographer first, then whoever else is credited. */
function creditsOf(d: NasaData): string[] {
  const names = [d.photographer, d.secondary_creator].flatMap((c) => plain(c) ?? []);
  return [...new Set(names.map(withoutNotice).filter(Boolean))];
}

/**
 * Any copyright notice in the record, in its own words. NASA has no rights
 * field: a notice sits in a credit, or in a sentence of the description.
 */
function noticeOf(d: NasaData): string | undefined {
  const credit = [d.secondary_creator, d.photographer].map(plain).find((c) => c && COPYRIGHT.test(c));
  if (credit) return credit;
  return plain(d.description)
    ?.split(/(?<=[.!?])\s+/)
    .find((s) => COPYRIGHT.test(s) && !/not subject to copyright/i.test(s))
    ?.slice(0, 300);
}

function rightsOf(d: NasaData) {
  const notice = noticeOf(d);
  return {
    licenseName: notice ? "Third-party copyright notice in record" : "NASA media usage guidelines",
    licenseUrl: GUIDELINES,
    license: notice
      ? `The record carries a copyright notice: "${notice}". Ask the copyright holder before reuse. See ${GUIDELINES}`
      : `NASA material is generally not subject to copyright in the United States, but NASA states no rights for each item. See ${GUIDELINES}`,
  };
}

/**
 * The day given for the item. Goddard's bulk upload of December 2017 dates
 * everything to the upload (its id says so), so those get no date.
 */
function dateOf(d: NasaData): string | undefined {
  if (/^GSFC_20171208_/i.test(d.nasa_id ?? "")) return undefined;
  return d.date_created?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
}

const secure = (url: string | undefined) => url?.replace(/^http:/, "https:").replace(/ /g, "%20");

function imagesOf(item: NasaItem) {
  const images = (item.links ?? []).filter((l) => l.href && l.render === "image");
  const preview = images.find((l) => l.rel === "preview");
  const [view] = images
    .filter((l) => l.width && l.width <= VIEW_WIDTH && /\.(jpe?g|png)$/i.test(l.href!))
    .sort((a, b) => b.width! - a.width!);
  return {
    imageUrl: secure((view ?? preview)?.href),
    thumbnailUrl: secure((preview ?? view)?.href),
  };
}

function toCompact(item: NasaItem): Artwork | undefined {
  const d = item.data?.[0];
  if (!d?.nasa_id) return undefined;
  return {
    source: "nasa",
    id: d.nasa_id,
    title: plain(d.title) ?? "Untitled",
    artist: creditsOf(d).join("; ") || undefined,
    date: dateOf(d),
    // NASA does not say how a picture was made, only that it is one.
    medium: { video: "Video", audio: "Audio" }[d.media_type ?? ""],
    ...imagesOf(item),
    museumUrl: `${PAGE}/${encodeURIComponent(d.nasa_id)}`,
    licenseName: rightsOf(d).licenseName,
  };
}

function toDetail(item: NasaItem, compact: Artwork): ArtworkDetail {
  const d = item.data?.[0] ?? {};
  // Goddard ends its descriptions with links to its policy and social media.
  const description = plain(d.description)?.replace(/\s*NASA image use policy\..*$/i, "");
  const credits = creditsOf(d);
  return {
    ...compact,
    fullImageUrl: secure(item.links?.find((l) => l.rel === "canonical" && l.render === "image")?.href),
    department: d.center,
    creditLine: credits.join("; ") || undefined,
    // Each credit whole: "NASA/Johns Hopkins University/…" is not a list of people.
    makers: credits.map((name) => ({ name })),
    accessionNumber: d.nasa_id,
    ...rightsOf(d),
    description:
      description && description.length > DESCRIPTION_LIMIT
        ? `${description.slice(0, DESCRIPTION_LIMIT).trimEnd()}…`
        : description,
  };
}

// --- Provider ----------------------------------------------------------------

async function find(params: Record<string, string>): Promise<NasaItem[]> {
  const res = await getJson<SearchResponse>(`${BASE}/search?${new URLSearchParams(params)}`);
  return res.collection?.items ?? [];
}

export const nasaProvider: Provider = {
  id: "nasa",
  name: "NASA Image and Video Library",

  isAvailable() {
    return true;
  },

  async search(query, limit, { withImages } = {}) {
    const items = await find({
      q: query,
      page_size: String(Math.min(limit, MAX_PAGE)),
      // Films have a still, but it is not the work.
      ...(withImages ? { media_type: "image" } : {}),
    });
    return items.flatMap((item) => toCompact(item) ?? []).slice(0, limit);
  },

  async getArtwork(id) {
    const wanted = id.trim();
    const item = (await find({ nasa_id: wanted })).find((i) => i.data?.[0]?.nasa_id === wanted);
    const compact = item && toCompact(item);
    if (!item || !compact) throw new Error(`No NASA item found for '${id}'.`);
    return toDetail(item, compact);
  },
};
