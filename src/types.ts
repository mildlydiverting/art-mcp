/** Identifiers for each supported museum data source. */
export const SOURCES = [
  "met",
  "artic",
  "cleveland",
  "harvard",
  "rijksmuseum",
  "nationalgallery",
  "whitney",
  "smk",
  "risd",
  "getty",
  "vam",
  "smithsonian",
  "japansearch",
  "tepapa",
  "europeana",
  "europeana-archives",
  "parismusees",
  "puam",
  "mds",
  "wellcome",
  "wellcome-library",
  "nasa",
  "fng",
  "wikidata",
] as const;

export type Source = (typeof SOURCES)[number];

/** Someone credited with making a work. */
export interface Maker {
  /** In reading order, with any attribution wording: "Vincent van Gogh", "Style of Rembrandt". */
  name: string;
  /** Set only when the source gives the surname separately. Never guessed. */
  family?: string;
  given?: string;
}

/** Compact record returned from a search. */
export interface Artwork {
  source: Source;
  /** Provider-native identifier, always stringified. */
  id: string;
  title: string;
  /**
   * Title in the object's own language and script, when the source publishes
   * one. Sources outside the Anglophone world often have no English title at
   * all, in which case `title` carries the original and this repeats it.
   */
  titleOriginal?: string;
  /** BCP-47 tag for `title`, e.g. "ja". Omitted when the source is English. */
  language?: string;
  artist?: string;
  date?: string;
  /**
   * Materials and technique, or the nearest thing the source has. In search
   * results only where the source sends it without a further request.
   */
  medium?: string;
  /** Smaller image suitable for previews. */
  thumbnailUrl?: string;
  /** Best full-size image URL, when available. */
  imageUrl?: string;
  /** Page for this object on the museum's own website. */
  museumUrl?: string;
  /**
   * Short name for the rights in the image: "CC0 1.0", "In Copyright". Absent
   * when the source does not say.
   */
  licenseName?: string;
}

/** Full record returned when fetching a single artwork. */
export interface ArtworkDetail extends Artwork {
  /**
   * Original-resolution image, when the source offers one and `imageUrl` is a
   * smaller rendition. Can be many MB, so get_artwork_image never downloads it.
   */
  fullImageUrl?: string;
  dimensions?: string;
  department?: string;
  culture?: string;
  /** Where the object was made, when the source distinguishes it from culture. */
  originPlace?: string;
  creditLine?: string;
  /** Extra wording the museum asks for when its image is used. */
  imageCredit?: string;
  isPublicDomain?: boolean;
  /**
   * Rights in the source's own terms, e.g. "CC0", "CC BY-NC-SA". Many
   * collections publish licences that `isPublicDomain` cannot express.
   */
  license?: string;
  /** Page for the licence or rights statement named in `licenseName`. */
  licenseUrl?: string;
  /** The museum's own number for the object, e.g. "90.PA.20". */
  accessionNumber?: string;
  /** Who holds the work. Set by aggregators; single museums are known already. */
  institution?: string;
  institutionLocation?: string;
  /** Set when names can be given better than by reading `artist`. */
  makers?: Maker[];
  /** The source's own account of the artist's life. Only on the full record. */
  artistBiography?: string;
  description?: string;
}

export interface SearchOptions {
  /** Return only works with an image. Off by default: search finds records. */
  withImages?: boolean;
}

/** Common interface every museum provider implements. */
export interface Provider {
  readonly id: Source;
  readonly name: string;
  /**
   * True for sources that an `all` search skips and that are searched only when
   * named, e.g. library and archive material that would swamp artwork results.
   */
  readonly onlyWhenNamed?: boolean;
  /**
   * True for sources whose search results never carry an image. A
   * `with_images` search does not call them: every result would be dropped.
   */
  readonly searchHasNoImages?: boolean;
  /** Whether the provider can currently be queried (e.g. required key present). */
  isAvailable(): boolean;
  search(query: string, limit: number, options?: SearchOptions): Promise<Artwork[]>;
  getArtwork(id: string): Promise<ArtworkDetail>;
}
