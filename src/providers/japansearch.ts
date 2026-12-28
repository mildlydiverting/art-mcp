import { getJson } from "../lib/http.js";
import { CC0, PUBLIC_DOMAIN_MARK } from "../lib/rights.js";
import type { Artwork, ArtworkDetail, Provider } from "../types.js";

// Japan Search is the National Diet Library's cross-sector aggregator: national
// museums, university archives, libraries and prefectural collections behind one
// index. Records are mostly in Japanese only (some museums add English titles),
// so queries land best in Japanese ("北斎" rather than "Hokusai").
const BASE = "https://jpsearch.go.jp/api/item";
const SEARCH = `${BASE}/search/jps-cross`;

/**
 * `contentsRightsType` codes, mapped to something a reader recognises. Codes
 * outside this table are passed through as-is rather than dropped.
 */
const RIGHTS: Record<string, string> = {
  cc0: "CC0",
  pdm: "Public Domain Mark",
  ccby: "CC BY",
  ccbysa: "CC BY-SA",
  ccbynd: "CC BY-ND",
  ccbync: "CC BY-NC",
  ccbyncsa: "CC BY-NC-SA",
  ccbyncnd: "CC BY-NC-ND",
  nocr_cont: "No copyright — contractual restrictions",
  nocr_other: "No copyright — other restrictions",
  incr: "In copyright",
  incr_edu: "In copyright — educational use permitted",
  uneval: "Copyright not evaluated",
  undet: "Copyright undetermined",
};

/** Codes that mean the work itself is free of copyright. */
const PUBLIC_DOMAIN = new Set(["cc0", "pdm"]);

interface JpsCommon {
  title?: string;
  titleYomi?: string;
  /** Given by some museums, e.g. the national museums' ColBase. */
  titleEn?: string;
  contributor?: string[];
  temporal?: string[];
  thumbnailUrl?: string[];
  contentsUrl?: string[];
  /** A IIIF *manifest* URL, not an image — never hand this to fetchImage. */
  iiifUrl?: string;
  linkUrl?: string;
  /** Usually a code such as "tnm", not a name. */
  provider?: string;
  providerUrl?: string;
  database?: string;
  contentsRightsType?: string;
  contentsType?: string;
  /** A string, sometimes with HTML in it. */
  description?: string;
  descriptionEn?: string;
  spatial?: string[];
  subject?: string[];
  type?: string[];
}

interface JpsItem {
  id: string;
  common?: JpsCommon;
}

interface JpsSearchResponse {
  list?: JpsItem[];
}

function first(list: string[] | undefined): string | undefined {
  return list?.find((v) => Boolean(v)) || undefined;
}

function joined(list: string[] | undefined): string | undefined {
  const values = (list ?? []).filter(Boolean);
  return values.length ? [...new Set(values)].join(", ") : undefined;
}

const DONOR = /寄贈|寄託|^Gift of |^Bequest of /i;
const HOLDER = /(博物館|美術館|教育委員会|Museum|Museum of Art)$/;

/**
 * `contributor` mixes makers with donors and the museum, sometimes in two
 * languages: ["葛飾北斎筆", "By Katsushika Hokusai (1760–1849)", "徳川宗敬氏寄贈",
 * "Gift of Mr. Tokugawa Muneyoshi", "東京国立博物館", "Tokyo National Museum"].
 */
function contributorsOf(c: JpsCommon) {
  const all = [...new Set((c.contributor ?? []).map((v) => v?.trim()))].filter((v) => v && v !== "-");
  const english = (list: string[]) => list.find((v) => /^[\x20-\u024f]+$/.test(v)) ?? list[0];
  const donors = all.filter((v) => DONOR.test(v));
  const holders = all.filter((v) => HOLDER.test(v) && !DONOR.test(v));
  const makers = all.filter((v) => !donors.includes(v) && !holders.includes(v));
  // The English form repeats the Japanese one, so give one or the other.
  const byline = makers.filter((v) => /^By /.test(v)).map((v) => v.slice(3));
  return {
    artist: (byline.length ? byline : makers).join("; ") || undefined,
    donor: english(donors),
    holder: english(holders),
  };
}

function dateOf(c: JpsCommon): string | undefined {
  const english = c.temporal?.find((t) => /^Dated /.test(t));
  return english?.slice("Dated ".length) ?? first(c.temporal);
}

const plain = (html: string | undefined) =>
  html?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || undefined;

/** A provider that is a name; codes such as "tnm" mean nothing to a reader. */
const nameOf = (provider: string | undefined) =>
  provider && !/^[\w.-]+$/.test(provider) ? provider : undefined;

function licenseOf(code: string | undefined): string | undefined {
  if (!code) return undefined;
  return RIGHTS[code] ?? code;
}

function toCompact(item: JpsItem): Artwork {
  const c = item.common ?? {};
  const original = c.title || undefined;
  const title = c.titleEn || original || "Untitled";
  const thumbnail = first(c.thumbnailUrl);
  return {
    source: "japansearch",
    id: item.id,
    title,
    // Carry the original explicitly so a client can tell a native title from an
    // English one rather than guessing from bytes.
    titleOriginal: original,
    ...(c.titleEn ? {} : { language: "ja" }),
    artist: contributorsOf(c).artist,
    date: dateOf(c),
    imageUrl: first(c.contentsUrl) ?? thumbnail,
    thumbnailUrl: thumbnail,
    museumUrl: c.linkUrl || undefined,
    licenseName: licenseOf(c.contentsRightsType),
  };
}

function toDetail(item: JpsItem): ArtworkDetail {
  const c = item.common ?? {};
  const { donor, holder } = contributorsOf(c);
  const code = c.contentsRightsType;
  return {
    ...toCompact(item),
    medium: joined(c.type),
    department: c.database || undefined,
    culture: joined(c.subject),
    originPlace: joined(c.spatial),
    creditLine: donor ?? nameOf(c.provider),
    // Its policy asks (as goodwill, not a condition) to name the database and
    // say the data came from Japan Search: https://jpsearch.go.jp/en/policy
    imageCredit: [c.database && `Database: ${c.database}`, "Retrieved from Japan Search (https://jpsearch.go.jp/)."]
      .filter(Boolean)
      .join(". "),
    isPublicDomain: code ? PUBLIC_DOMAIN.has(code) : undefined,
    license: licenseOf(code),
    // The other codes do not say which version of the licence applies.
    licenseUrl: code === "cc0" ? CC0.licenseUrl : code === "pdm" ? PUBLIC_DOMAIN_MARK.licenseUrl : undefined,
    institution: holder ?? nameOf(c.provider),
    description: plain(c.descriptionEn) ?? plain(c.description),
  };
}

export const japanSearchProvider: Provider = {
  id: "japansearch",
  name: "Japan Search (National Diet Library)",

  isAvailable() {
    return true;
  },

  async search(query, limit, { withImages } = {}) {
    // f-contents=image keeps text-only archival records out when images are wanted.
    const url = `${SEARCH}?keyword=${encodeURIComponent(
      query,
    )}&size=${limit}${withImages ? "&f-contents=image" : ""}`;
    const res = await getJson<JpsSearchResponse>(url);
    return (res.list ?? []).map(toCompact);
  },

  async getArtwork(id) {
    const item = await getJson<JpsItem>(`${BASE}/${encodeURIComponent(id)}`);
    // The detail endpoint returns the record without echoing its own id.
    return toDetail({ ...item, id: item.id ?? id });
  },
};
