import { getJson } from "../lib/http.js";
import { CC0, type Rights } from "../lib/rights.js";
import type { Artwork, ArtworkDetail, Provider } from "../types.js";

const BASE = "https://api.artic.edu/api/v1";
const IIIF = "https://www.artic.edu/iiif/2";

function imageUrls(imageId: string | null): {
  imageUrl?: string;
  thumbnailUrl?: string;
} {
  if (!imageId) return {};
  return {
    imageUrl: `${IIIF}/${imageId}/full/843,/0/default.jpg`,
    thumbnailUrl: `${IIIF}/${imageId}/full/200,/0/default.jpg`,
  };
}

interface ArticArtwork {
  id: number;
  title: string;
  artist_display: string;
  date_display: string;
  image_id: string | null;
  medium_display?: string;
  dimensions?: string;
  department_title?: string;
  place_of_origin?: string;
  credit_line?: string;
  is_public_domain?: boolean;
  copyright_notice?: string | null;
  main_reference_number?: string;
  is_zoomable?: boolean;
}

interface ArticSearchResponse {
  data: ArticArtwork[];
}

interface ArticDetailResponse {
  data: ArticArtwork;
}

const IMAGE_TERMS = "https://www.artic.edu/image-licensing";

function rightsOf(a: ArticArtwork): Rights & { license?: string } {
  if (a.is_public_domain === undefined) return {};
  if (a.is_public_domain) return { license: "CC0 (public domain)", ...CC0 };
  const notice = a.copyright_notice?.trim();
  return {
    license: `Not marked public domain by the museum${notice ? `. ${notice}` : ""}`,
    licenseName: notice || "Not marked public domain",
    licenseUrl: IMAGE_TERMS,
  };
}

/** "Vincent van Gogh\nDutch, 1853–1890" -> "Vincent van Gogh (Dutch, 1853–1890)". */
function artistOf(display: string | undefined): string | undefined {
  const lines = (display ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length === 2 && /\d/.test(lines[1])) return `${lines[0]} (${lines[1]})`;
  return lines.join("; ") || undefined;
}

function toCompact(a: ArticArtwork): Artwork {
  return {
    source: "artic",
    id: String(a.id),
    title: a.title || "Untitled",
    artist: artistOf(a.artist_display),
    date: a.date_display || undefined,
    medium: a.medium_display || undefined,
    museumUrl: `https://www.artic.edu/artworks/${a.id}`,
    ...imageUrls(a.image_id),
    licenseName: rightsOf(a).licenseName,
  };
}

/**
 * The caption the museum requests with reproductions:
 * "Artist. Title, Date. The Art Institute of Chicago."
 * https://www.artic.edu/image-licensing
 */
function captionOf(a: ArticArtwork): string {
  const artist = (a.artist_display ?? "").split("\n")[0].trim();
  const titled = [a.title || "Untitled", a.date_display].filter(Boolean).join(", ");
  return [artist, titled].filter(Boolean).join(". ") + ". The Art Institute of Chicago.";
}

function toDetail(a: ArticArtwork): ArtworkDetail {
  return {
    ...toCompact(a),
    dimensions: a.dimensions || undefined,
    department: a.department_title || undefined,
    culture: a.place_of_origin || undefined,
    creditLine: a.credit_line || undefined,
    isPublicDomain: a.is_public_domain,
    accessionNumber: a.main_reference_number || undefined,
    imageCredit: a.image_id ? captionOf(a) : undefined,
    ...rightsOf(a),
  };
}

export const articProvider: Provider = {
  id: "artic",
  name: "Art Institute of Chicago",

  isAvailable() {
    return true;
  },

  async search(query, limit) {
    const fields = "id,title,artist_display,date_display,image_id,medium_display,is_public_domain,copyright_notice";
    const url = `${BASE}/artworks/search?q=${encodeURIComponent(
      query,
    )}&limit=${limit}&fields=${fields}`;
    const res = await getJson<ArticSearchResponse>(url);
    return (res.data ?? []).map(toCompact);
  },

  async getArtwork(id) {
    const fields =
      "id,title,artist_display,date_display,image_id,medium_display,dimensions,department_title,place_of_origin,credit_line,is_public_domain,copyright_notice,main_reference_number";
    const url = `${BASE}/artworks/${encodeURIComponent(id)}?fields=${fields}`;
    const res = await getJson<ArticDetailResponse>(url);
    return toDetail(res.data);
  },
};
