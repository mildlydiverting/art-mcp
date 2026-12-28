import { getJson } from "../lib/http.js";
import { invertedName } from "../lib/citation.js";
import type { Artwork, ArtworkDetail, Provider } from "../types.js";

const BASE = "https://api.harvardartmuseums.org";

function apiKey(): string | undefined {
  return process.env.HARVARD_API_KEY?.trim() || undefined;
}

interface HarvardObject {
  objectid: number;
  title: string;
  /** `displayname` keeps the attribution: "After Peter Paul Rubens". */
  people?: { name: string; displayname?: string; prefix?: string | null; alphasort?: string; role: string }[];
  objectnumber?: string;
  copyright?: string | null;
  dated?: string;
  primaryimageurl?: string;
  url?: string;
  medium?: string;
  dimensions?: string;
  department?: string;
  culture?: string;
  creditline?: string;
  description?: string;
  verificationlevel?: number;
}

interface HarvardSearchResponse {
  records: HarvardObject[];
}

/** The API gives no licence, only a copyright notice on some works. */
const TERMS = "https://harvardartmuseums.org/licensing";

const makerOf = (o: HarvardObject) =>
  o.people?.find((p) => p.role === "Artist") ?? o.people?.[0];

function toCompact(o: HarvardObject): Artwork {
  const maker = makerOf(o);
  return {
    source: "harvard",
    id: String(o.objectid),
    title: o.title || "Untitled",
    artist: maker?.displayname || maker?.name || undefined,
    date: o.dated || undefined,
    imageUrl: o.primaryimageurl || undefined,
    thumbnailUrl: o.primaryimageurl || undefined,
    museumUrl: o.url || undefined,
    licenseName: o.copyright?.trim() || "Harvard Art Museums terms of use",
  };
}

function toDetail(o: HarvardObject): ArtworkDetail {
  const maker = makerOf(o);
  const name = maker?.displayname || maker?.name;
  return {
    ...toCompact(o),
    makers: name ? [{ name, ...(maker?.prefix ? {} : invertedName(maker?.alphasort)) }] : [],
    accessionNumber: o.objectnumber || undefined,
    license: `${o.copyright?.trim() ? `${o.copyright.trim()}. ` : ""}Personal, non-commercial use, with credit. See ${TERMS}`,
    licenseUrl: TERMS,
    medium: o.medium || undefined,
    dimensions: o.dimensions || undefined,
    department: o.department || undefined,
    culture: o.culture || undefined,
    creditLine: o.creditline || undefined,
    description: o.description || undefined,
  };
}

export const harvardProvider: Provider = {
  id: "harvard",
  name: "Harvard Art Museums",

  isAvailable() {
    return apiKey() !== undefined;
  },

  async search(query, limit, { withImages } = {}) {
    const key = apiKey();
    if (!key) throw new Error("HARVARD_API_KEY is not set");
    const url = `${BASE}/object?apikey=${key}&q=${encodeURIComponent(
      query,
    )}&size=${limit}&sort=rank${withImages ? "&hasimage=1" : ""}`;
    const res = await getJson<HarvardSearchResponse>(url, { secret: key });
    return (res.records ?? []).map(toCompact);
  },

  async getArtwork(id) {
    const key = apiKey();
    if (!key) throw new Error("HARVARD_API_KEY is not set");
    const url = `${BASE}/object/${encodeURIComponent(id)}?apikey=${key}`;
    const res = await getJson<HarvardObject>(url, { secret: key });
    return toDetail(res);
  },
};
