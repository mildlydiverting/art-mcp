import { getJson } from "../lib/http.js";
import { CC0, type Rights } from "../lib/rights.js";
import type { Artwork, ArtworkDetail, Provider } from "../types.js";

const BASE = "https://openaccess-api.clevelandart.org/api/artworks";

interface ClevelandImage {
  url: string;
}

interface ClevelandCreator {
  description: string;
  /** "studio of", "follower of", "after"; or "and" before a second creator. */
  qualifier?: string | null;
  biography?: string | null;
}

interface ClevelandArtwork {
  id: number;
  accession_number: string;
  title: string;
  creation_date: string;
  creators?: ClevelandCreator[];
  images?: {
    web?: ClevelandImage;
    print?: ClevelandImage;
    full?: ClevelandImage;
  };
  url?: string;
  technique?: string;
  measurements?: string;
  department?: string;
  culture?: string[];
  creditline?: string;
  share_license_status?: string;
  copyright?: string | null;
  description?: string;
}

interface ClevelandListResponse {
  data: ClevelandArtwork[];
}

interface ClevelandDetailResponse {
  data: ClevelandArtwork;
}

/** The first creator, plus any the museum joins on with "and" ("... and Studio"). */
function artistOf(creators: ClevelandCreator[] = []): string | undefined {
  return (
    creators
      .filter((c, i) => c.description && (i === 0 || c.qualifier === "and"))
      .map((c) => (c.qualifier ? `${c.qualifier} ${c.description}` : c.description))
      .join(" ") || undefined
  );
}

// Search asks only for what toCompact reads. Biographies still arrive, inside `creators`.
const SEARCH_FIELDS = "title,creation_date,technique,creators,images,url,share_license_status,copyright";

/**
 * The museum's life story of the first artist. Left out when the work is only
 * "after", "follower of" and the like, so it is not read as the maker's own.
 */
function biographyOf(creators: ClevelandCreator[] = []): string | undefined {
  const [first] = creators;
  return (!first?.qualifier && first?.biography?.trim()) || undefined;
}

const TERMS = "https://www.clevelandart.org/open-access";

function rightsOf(a: ClevelandArtwork): Rights & { license?: string } {
  const status = a.share_license_status?.trim();
  if (status === "CC0") return { license: "CC0", ...CC0 };
  const notice = a.copyright?.trim();
  const stated = [status, notice].filter(Boolean).join(". ");
  return stated ? { license: stated, licenseName: notice || status, licenseUrl: TERMS } : {};
}

function toCompact(a: ClevelandArtwork): Artwork {
  return {
    source: "cleveland",
    id: String(a.id),
    title: a.title || "Untitled",
    artist: artistOf(a.creators),
    date: a.creation_date || undefined,
    medium: a.technique || undefined,
    imageUrl: a.images?.web?.url ?? a.images?.print?.url ?? a.images?.full?.url,
    thumbnailUrl: a.images?.web?.url,
    museumUrl: a.url || undefined,
    licenseName: rightsOf(a).licenseName,
  };
}

function toDetail(a: ClevelandArtwork): ArtworkDetail {
  return {
    ...toCompact(a),
    artistBiography: biographyOf(a.creators),
    dimensions: a.measurements || undefined,
    department: a.department || undefined,
    culture: a.culture?.join(", ") || undefined,
    creditLine: a.creditline || undefined,
    isPublicDomain: a.share_license_status === "CC0",
    accessionNumber: a.accession_number || undefined,
    ...rightsOf(a),
    description: a.description || undefined,
  };
}

export const clevelandProvider: Provider = {
  id: "cleveland",
  name: "Cleveland Museum of Art",

  isAvailable() {
    return true;
  },

  async search(query, limit, { withImages } = {}) {
    const url = `${BASE}?q=${encodeURIComponent(
      query,
    )}&limit=${limit}&fields=${SEARCH_FIELDS}${withImages ? "&has_image=1" : ""}`;
    const res = await getJson<ClevelandListResponse>(url);
    return (res.data ?? []).map(toCompact);
  },

  async getArtwork(id) {
    const res = await getJson<ClevelandDetailResponse>(
      `${BASE}/${encodeURIComponent(id)}`,
    );
    return toDetail(res.data);
  },
};
