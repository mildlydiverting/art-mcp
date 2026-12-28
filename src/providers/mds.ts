import { getJson, HttpError } from "../lib/http.js";
import { FULL_WIDTH, iiifImageUrl, THUMB_WIDTH } from "../lib/iiif.js";
import type { Artwork, ArtworkDetail, Provider } from "../types.js";

// Museum Data Service: object records from UK museums, in Spectrum fields.
// Docs: https://museumdata.uk/using-data/our-apis/ (spec at api.museumdata.uk/api/spec)
// Search returns summaries only, with no image links, so images come from the
// full record. Fetching one per hit would be an unnecessary load on the service
// (see its fair use guidance), so search results carry no thumbnails.
// MDS holds no image files; records link to wherever the museum keeps them.
const BASE = "https://api.museumdata.uk/api/v2";
const RECORD_PAGE = "https://museumdata.uk/objects/";

/** Longest description or title to return. */
const DESCRIPTION_LIMIT = 2_000;
const TITLE_LIMIT = 120;

// --- API shapes (only the parts we read) -------------------------------------

interface MdsSummary {
  title?: string[];
  pid?: string[];
  object_name?: string[];
  description?: string[];
  object_production_person?: string[];
  credit_line?: string[];
  data_use_licence?: string[];
  licence_url?: string[];
  images_potentially_available?: string[];
}

interface MdsUnit {
  type?: string;
  value?: unknown;
  units?: MdsUnit[];
}

interface MdsRecord {
  "@admin"?: { uid?: string; data_source?: { organisation?: string } };
  summary?: MdsSummary;
  "@document"?: { units?: MdsUnit[] };
}

// --- Reading Spectrum units --------------------------------------------------

const clean = (v: unknown): string | undefined => {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const t = String(v).replace(/\s+/g, " ").trim();
  return t ? t : undefined;
};

const first = (values: string[] | undefined): string | undefined =>
  values?.map(clean).find(Boolean);

const truncate = (text: string, limit: number): string =>
  text.length > limit ? `${text.slice(0, limit)}…` : text;

const unitsOf = (units: MdsUnit[] | undefined, name: string): MdsUnit[] =>
  (units ?? []).filter((u) => u.type === `spectrum/${name}`);

const valuesOf = (units: MdsUnit[] | undefined, name: string): string[] =>
  unitsOf(units, name).flatMap((u) => clean(u.value) ?? []);

const joined = (values: string[], separator = "; "): string | undefined =>
  [...new Set(values)].join(separator) || undefined;

/** People and organisations who made the object, leaving out "unknown". */
function makers(values: string[]): string | undefined {
  return joined(values.filter((v) => !/^(unknown|not known|anon\.?)$/i.test(v)));
}

/** e.g. "Height 140 mm (whole)". Some museums put words in the value: skipped. */
function dimensionsOf(units: MdsUnit[]): string | undefined {
  const lines = unitsOf(units, "dimension").flatMap((d) => {
    const size = first(valuesOf(d.units, "dimension_value"));
    if (!size || !/\d/.test(size)) return [];
    const unit = first(valuesOf(d.units, "dimension_measurement_unit"));
    const part = first(valuesOf(d.units, "dimension_measured_part"));
    const label = clean(d.value);
    return [[label, size, unit, part && `(${part})`].filter(Boolean).join(" ")];
  });
  return joined(lines);
}

// --- Links and images ---------------------------------------------------------

/**
 * A web link from a record. Records are contributed by many museums, and
 * get_artwork_image downloads what they point at, so refuse local addresses.
 */
function webUrl(value: string | undefined): URL | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    // IP addresses, and bare names such as "localhost" or an intranet host.
    const host = url.hostname;
    if (!host.includes(".") || /^[\d.]+$/.test(host) || host.endsWith(".local")) return undefined;
    return url;
  } catch {
    return undefined;
  }
}

const IMAGE_PATH = /\.(jpe?g|png|gif|webp)$/i;

/**
 * A "reproduction location" may be an image file, a web page or a shelf mark.
 * Only an image file is usable. V&A records give a 100px IIIF thumbnail, so ask
 * its image server for the sizes the V&A source uses.
 */
function images(units: MdsUnit[]): Pick<ArtworkDetail, "imageUrl" | "thumbnailUrl"> {
  for (const value of valuesOf(units, "current_reproduction_location")) {
    const url = webUrl(value);
    if (!url || !IMAGE_PATH.test(url.pathname)) continue;
    const vam =
      url.hostname === "framemark.vam.ac.uk" &&
      url.href.match(/^(.*)\/full\/[^/]+\/0\/default\.jpg$/)?.[1];
    return vam
      ? { imageUrl: iiifImageUrl(vam, FULL_WIDTH), thumbnailUrl: iiifImageUrl(vam, THUMB_WIDTH) }
      : { imageUrl: url.href };
  }
  return {};
}

/** The museum's own online record, when the MDS record links to one. */
function museumPage(units: MdsUnit[]): string | undefined {
  for (const text of unitsOf(units, "text")) {
    const reason = first(valuesOf(text.units, "text_reason"));
    if (!reason || !/online record/i.test(reason)) continue;
    const url = webUrl(clean(text.value));
    if (url) return url.href;
  }
  return undefined;
}

// --- Mapping -------------------------------------------------------------------

function titleOf(s: MdsSummary): string {
  return truncate(
    first(s.title) ?? first(s.object_name) ?? first(s.description) ?? "Untitled",
    TITLE_LIMIT,
  );
}

function idOf(record: MdsRecord): string | undefined {
  return first(record.summary?.pid) ?? clean(record["@admin"]?.uid);
}

function toCompact(record: MdsRecord, id: string): Artwork {
  const s = record.summary ?? {};
  return {
    source: "mds",
    id,
    title: titleOf(s),
    artist: makers((s.object_production_person ?? []).flatMap((v) => clean(v) ?? [])),
    museumUrl: `${RECORD_PAGE}${id}`,
  };
}

/** The licence MDS publishes covers the record's data, not any linked image. */
function licenseOf(s: MdsSummary): string {
  const name = first(s.data_use_licence);
  const url = first(s.licence_url);
  const data = name ? `${name}${url ? ` (${url})` : ""}` : "not stated";
  return `Record data: ${data}. Image rights: not stated; check with the museum.`;
}

/** MDS asks for attribution to both the museum and the service. */
function creditOf(record: MdsRecord, id: string): string {
  const museum = clean(record["@admin"]?.data_source?.organisation) ?? "the contributing museum";
  const own = first(record.summary?.credit_line);
  // The terms' example ends "Licensed under [licence]". That licence covers the
  // record's data only, so say so.
  const licence = first(record.summary?.data_use_licence);
  return [
    own,
    `Data courtesy of ${museum} via museumdata.uk (${RECORD_PAGE}${id})`,
    licence && `Record data licensed under ${licence}`,
  ]
    .filter(Boolean)
    .join(". ");
}

function toDetail(record: MdsRecord, id: string): ArtworkDetail {
  const s = record.summary ?? {};
  const units = record["@document"]?.units ?? [];
  const compact = toCompact(record, id);
  const hasImages = s.images_potentially_available?.includes("public");
  const description = joined(
    [...valuesOf(units, "brief_description"), ...valuesOf(units, "physical_description")],
    "\n\n",
  ) ?? joined(s.description ?? [], "\n\n");

  return {
    ...compact,
    artist:
      makers([
        ...valuesOf(units, "object_production_person"),
        ...valuesOf(units, "object_production_organisation"),
      ]) ?? compact.artist,
    date: joined(valuesOf(units, "object_production_date")),
    ...(hasImages ? images(units) : {}),
    museumUrl: museumPage(units) ?? compact.museumUrl,
    medium: joined([...valuesOf(units, "material"), ...valuesOf(units, "technique")]),
    dimensions: dimensionsOf(units),
    // An aggregator: which museum holds it matters more than its internal department.
    department: clean(record["@admin"]?.data_source?.organisation),
    originPlace: joined(valuesOf(units, "object_production_place")),
    creditLine: creditOf(record, id),
    // No licenseName: MDS states rights for the record, never for the image.
    license: licenseOf(s),
    accessionNumber: first(valuesOf(units, "object_number")),
    institution: clean(record["@admin"]?.data_source?.organisation),
    description: description && truncate(description, DESCRIPTION_LIMIT),
  };
}

// --- Requests ------------------------------------------------------------------

function apiKey(): string | undefined {
  return process.env.MUSEUMDATASERVICE_API_KEY?.trim() || undefined;
}

async function get<T>(path: string): Promise<T> {
  const key = apiKey();
  if (!key) throw new Error("MUSEUMDATASERVICE_API_KEY is not set");
  return getJson<T>(`${BASE}/${path}`, {
    headers: { Authorization: `Bearer ${key}` },
    secret: key,
  });
}

/**
 * The search box reads operators. Keep "quoted phrases" and hyphenated names,
 * and turn the rest into spaces so punctuation cannot change the meaning.
 */
function plainQuery(query: string): string {
  const text = query
    .replace(/[+|()~*]/g, " ")
    .replace(/(^|\s)-+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  // An unpaired quote would be a half-open phrase.
  return (text.split('"').length - 1) % 2 ? text.replace(/"/g, "") : text;
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export const mdsProvider: Provider = {
  id: "mds",
  name: "Museum Data Service (UK)",

  searchHasNoImages: true,
  isAvailable() {
    return apiKey() !== undefined;
  },

  async search(query, limit) {
    const q = plainQuery(query);
    if (!q) return [];
    const params = new URLSearchParams({ q, size: String(limit) });
    // No `data` at all when nothing matches.
    const res = await get<{ data?: MdsRecord[] }>(`search?${params}`);
    return (res.data ?? []).flatMap((record) => {
      const id = idOf(record);
      return id ? [toCompact(record, id)] : [];
    });
  },

  async getArtwork(id) {
    // Accept the bare PID or a museumdata.uk record link.
    const pid = id.match(UUID)?.[0];
    const notFound = () =>
      new Error(`No Museum Data Service record found for '${id}'. Use the id from search results.`);
    if (!pid) throw notFound();
    let res: MdsRecord & { data?: MdsRecord | MdsRecord[] };
    try {
      res = await get(`get?${new URLSearchParams({ pid })}`);
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) throw notFound();
      throw err;
    }
    const record = [res.data ?? res].flat()[0];
    if (!record?.summary) throw notFound();
    return toDetail(record, pid);
  },
};
