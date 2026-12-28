import { getJson } from "../lib/http.js";
import { invertedName } from "../lib/citation.js";
import { CC0 } from "../lib/rights.js";
import type { Artwork, ArtworkDetail, Provider } from "../types.js";

const BASE = "https://collectionapi.metmuseum.org/public/collection/v1";
const BASE_V11 = "https://collectionapi.metmuseum.org/public/collection/v1.1";

interface MetSearchResponse {
  total: number;
  objectIDs: number[] | null;
}

interface MetObject {
  objectID: number;
  accessionNumber?: string;
  /** "Gogh, Vincent van" */
  artistAlphaSort?: string;
  rightsAndReproduction?: string;
  title: string;
  artistDisplayName: string;
  /** "Style of", "Follower of", "After": without it the work reads as autograph. */
  artistPrefix?: string;
  artistSuffix?: string;
  objectDate: string;
  primaryImage: string;
  primaryImageSmall: string;
  objectURL: string;
  medium: string;
  dimensions: string;
  department: string;
  culture: string;
  creditLine: string;
  isPublicDomain: boolean;
}

function artistOf(obj: MetObject): string | undefined {
  if (!obj.artistDisplayName) return undefined;
  return [obj.artistPrefix, obj.artistDisplayName, obj.artistSuffix]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/ ,/g, ",");
}

const TERMS = "https://www.metmuseum.org/policies/terms-and-conditions";

/** Open Access means CC0. Otherwise pass on the notice, if the Met gives one. */
function rightsOf(obj: MetObject) {
  if (obj.isPublicDomain) return { license: "CC0 (Met Open Access)", ...CC0 };
  const notice = obj.rightsAndReproduction?.trim();
  return {
    license: `Not marked Open Access by the Met${notice ? `. ${notice}` : ""}`,
    licenseName: notice || "Not Open Access",
    licenseUrl: TERMS,
  };
}

function toDetail(obj: MetObject): ArtworkDetail {
  const artist = artistOf(obj);
  const qualified = Boolean(obj.artistPrefix?.trim() || obj.artistSuffix?.trim());
  return {
    source: "met",
    id: String(obj.objectID),
    title: obj.title || "Untitled",
    artist,
    makers: artist ? [{ name: artist, ...(qualified ? {} : invertedName(obj.artistAlphaSort)) }] : [],
    date: obj.objectDate || undefined,
    thumbnailUrl: obj.primaryImageSmall || undefined,
    // primaryImage is the original upload, often 8MB+; primaryImageSmall is a
    // web-sized rendition (~200KB) that is plenty for viewing.
    imageUrl: obj.primaryImageSmall || obj.primaryImage || undefined,
    fullImageUrl: obj.primaryImage || undefined,
    museumUrl: obj.objectURL || undefined,
    medium: obj.medium || undefined,
    dimensions: obj.dimensions || undefined,
    department: obj.department || undefined,
    culture: obj.culture || undefined,
    creditLine: obj.creditLine || undefined,
    isPublicDomain: obj.isPublicDomain,
    accessionNumber: obj.accessionNumber || undefined,
    ...rightsOf(obj),
  };
}

async function fetchObject(id: string | number): Promise<MetObject> {
  return getJson<MetObject>(`${BASE}/objects/${id}`);
}

export const metProvider: Provider = {
  id: "met",
  name: "The Metropolitan Museum of Art",

  isAvailable() {
    return true;
  },

  async search(query, limit, { withImages } = {}) {
    // /v1/search was retired on 2026-10-01; v1.1 is Elastic-backed and paginated.
    const url = `${BASE_V11}/search?q=${encodeURIComponent(query)}&limit=${limit}${withImages ? "&hasImages=true" : ""}`;
    const res = await getJson<MetSearchResponse>(url);
    const ids = (res.objectIDs ?? []).slice(0, limit);
    // The search endpoint returns only IDs; hydrate each in parallel.
    const objects = await Promise.allSettled(ids.map((id) => fetchObject(id)));
    const results: Artwork[] = [];
    for (const r of objects) {
      if (r.status === "fulfilled") {
        const d = toDetail(r.value);
        const { fullImageUrl, medium, dimensions, department, culture, creditLine, isPublicDomain, license, licenseUrl, accessionNumber, makers, ...compact } =
          d;
        results.push(compact);
      }
    }
    return results;
  },

  async getArtwork(id) {
    return toDetail(await fetchObject(id));
  },
};
