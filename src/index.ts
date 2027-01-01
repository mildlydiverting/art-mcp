#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { getArtist } from "./lib/artist.js";
import { CITATION_STYLES, citationNotes, cite, type CitationStyle } from "./lib/citation.js";
import { fetchImage } from "./lib/image.js";
import { availableProviders, getProvider, providers } from "./providers/index.js";
import type { Artwork } from "./types.js";
import { SOURCES } from "./types.js";
import { VERSION } from "./version.js";

const sourceEnum = z.enum(SOURCES);

const server = new McpServer({
  name: "art-mcp",
  version: VERSION,
});

function textResult(data: unknown) {
  return {
    content: [
      { type: "text" as const, text: JSON.stringify(data, null, 2) },
    ],
  };
}

function errorResult(message: string) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}

// --- list_sources -----------------------------------------------------------
server.registerTool(
  "list_sources",
  {
    title: "List museum sources",
    description:
      "List the museum data sources this server can query and whether each is currently available. Sources needing an API key are unavailable until the key is configured. A source marked onlyWhenNamed is skipped by an 'all' search and must be named.",
    inputSchema: {},
  },
  async () => {
    const list = providers.map((p) => ({
      source: p.id,
      name: p.name,
      available: p.isAvailable(),
      ...(p.onlyWhenNamed ? { onlyWhenNamed: true } : {}),
    }));
    return textResult(list);
  },
);

// --- search_artworks --------------------------------------------------------
server.registerTool(
  "search_artworks",
  {
    title: "Search artworks",
    description:
      "Search museum collections for artworks. Returns compact results including a `source` and `id` used with get_artwork or get_artwork_image.\n\n" +
      "IMPORTANT — this matches keywords against catalog metadata; it is not semantic search. Artist names, titles, cultures, and periods work well. Descriptions of subject matter work badly: a query like 'man crossing a bridge' matches any record containing 'man', 'bridge', or names like 'Bridges' and 'Cross', and buries the relevant results.\n\n" +
      "So translate the user's intent into catalog vocabulary before calling. If you can name a likely artist, school, or title from your own knowledge, search for that instead — e.g. prefer 'Hokusai' or 'Hiroshige Tokaido' over 'japanese painting of a bridge'. Searching a subject phrase directly is a last resort; if you must, use one or two distinctive nouns rather than a sentence.\n\n" +
      "TWO SEARCH MODES, set with `mode`. 'records' (the default) finds records of works of art, with or without images. 'with_images' finds only works that have an image: use it whenever the user wants to see works. An image may still be restricted or fail to load. 'risd' and 'mds' search results never carry images, so 'with_images' returns nothing from them.\n\n" +
      "Results are deliberately brief. Most include `medium` where the museum sends it; a missing `medium` means it was not sent, not that none is recorded. 'vam', 'getty', 'europeana', 'parismusees', 'mds' and 'wikidata' give it only in get_artwork. For more about a work or its artist, call get_artwork: it returns the full record, and for some Cleveland works an `artistBiography`. For the artist alone, call get_artist.\n\n" +
      "Results are ordered by each museum's own relevance ranking, which is often weak — scan the whole list rather than assuming the first hit is best.\n\n" +
      "CHOOSING A SOURCE. 'all' is a fine default, but naming a source is much better when the work has an obvious home. Eleven of the twenty-four sources hold mostly Western art (met, artic, cleveland, harvard, rijksmuseum, nationalgallery, whitney, smk, getty, risd, parismusees); for anything else, reach for these first:\n" +
      "- Japanese art and objects → 'japansearch' (Japan's national aggregator), then 'vam', 'met'\n" +
      "- Chinese, Korean, South and Southeast Asian, Islamic → 'vam', then 'smithsonian'\n" +
      "- African art → 'smithsonian' with `unit_code:NMAfA` in the query, then 'vam'\n" +
      "- Indigenous Americas and pre-Columbian → 'smithsonian' with `unit_code:NMAI`\n" +
      "- 'risd' (RISD Museum) returns descriptions and links but never images, so do not expect get_artwork_image to work on it\n" +
      "- Library and archive material (books, manuscripts, newspapers, audio, video, 3D) → 'europeana-archives' only; an 'all' search never includes it\n" +
      "- Medicine, health, the body, anatomy, public health posters and other ephemera, medical film and photography → 'wellcome'; its books, journals and archives → 'wellcome-library' only (an 'all' search never includes it)\n" +
      "- Māori and Pacific → 'tepapa'\n" +
      "- UK museums, local and social history, everyday objects and oddities → 'mds' (Museum Data Service). Search results never include images; call get_artwork to see whether a record links one\n" +
      "- Smaller European museums, libraries and archives, and photographs (including portraits) → 'europeana' (an aggregator, so it also returns works held by museums that have their own source)\n" +
      "- Space, Earth from above, aircraft and rockets, and unexpected finds → 'nasa' (photographs, artist's concepts, film and audio). It is not an art collection: an artist's name may find a crater on Mercury or a member of staff\n" +
      "- Finnish art, Nordic and European painting, artists' letters and archives → 'fng' (Finnish National Gallery). Get a work's details soon after searching for it: the museum cannot fetch one object by id\n" +
      "- Latin American art, and anywhere else with no museum API → 'wikidata'\n\n" +
      "Source-specific quirks worth knowing:\n" +
      "- 'smithsonian' accepts field filters in the query, so `unit_code:NMAfA` or `unit_code:FSG` (Asian art) narrows 21 museums to one. Write it as a plain AND term — 'Nasca AND unit_code:NMAI' — and do not parenthesise it, which makes the filter silently drop. Note that `unit_code:NMAI` returns metadata but essentially never images, so use it to find and read about Indigenous American works, not to display them.\n" +
      "- 'japansearch' catalogs in Japanese, with few English titles — query it in Japanese ('北斎', '浮世絵') for good recall, and expect most titles to come back in Japanese with a `language` field marking them; that is correct output, not a failure.\n" +
      "- 'parismusees' (the City of Paris museums) catalogues in French. Translate the query into French first ('femme dessin', not 'woman drawing'). An 'all' search sends the same words to every museum, so search this one separately in French. Every word must match, so use one or two. Artist names work as they are.\n" +
      "- 'tepapa' images are mostly 'All Rights Reserved' under Te Papa's cultural protocols for taonga Māori. They can still be fetched and viewed, but check `license` from get_artwork before suggesting a work can be reused.",
    inputSchema: {
      query: z
        .string()
        .min(1)
        .describe(
          "Catalog keywords — ideally an artist name, title, culture, or period, e.g. 'Katsushika Hokusai' or 'Edo period landscape'. Avoid full sentences and subject descriptions.",
        ),
      source: sourceEnum
        .or(z.literal("all"))
        .optional()
        .describe(
          "A specific museum source, or 'all' (default) to search every available source. An all-source search costs several seconds — 'rijksmuseum' has no free-text search, and 'wikidata' runs a SPARQL query — so name a source when you know which one holds the work.",
        ),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe("Max results per source (default 10)."),
      mode: z
        .enum(["records", "with_images"])
        .optional()
        .describe(
          "'records' (default): find records of works of art, with or without images. 'with_images': only works that have an image.",
        ),
    },
  },
  async ({ query, source, limit, mode }) => {
    const withImages = mode === "with_images";
    const perSource = limit ?? 10;
    const targets =
      !source || source === "all"
        ? availableProviders()
        : [getProvider(source)].filter(
            (p): p is NonNullable<typeof p> => p !== undefined && p.isAvailable(),
          );

    if (targets.length === 0) {
      return errorResult(
        source && source !== "all"
          ? `Source '${source}' is not available (missing API key?). Use list_sources to see what's available.`
          : "No sources are currently available.",
      );
    }

    // Don't ask a museum for results that would all be thrown away.
    const searched = withImages ? targets.filter((p) => !p.searchHasNoImages) : targets;

    const settled = await Promise.allSettled(
      searched.map((p) => p.search(query, perSource, { withImages })),
    );

    const results: Artwork[] = [];
    const errors: string[] = [];
    settled.forEach((r, i) => {
      if (r.status === "fulfilled") {
        // Not every source can filter at its end, so check here too.
        results.push(
          ...(withImages ? r.value.filter((w) => w.thumbnailUrl ?? w.imageUrl) : r.value),
        );
      } else {
        errors.push(`${searched[i].id}: ${r.reason?.message ?? r.reason}`);
      }
    });

    return textResult({
      count: results.length,
      results,
      ...(errors.length ? { errors } : {}),
    });
  },
);

// --- get_artwork ------------------------------------------------------------
server.registerTool(
  "get_artwork",
  {
    title: "Get artwork details",
    description:
      "Fetch full catalog details for a single artwork by its source and id (as returned by search_artworks) — medium, dimensions, department, culture, where it was made, credit line, and rights where the museum publishes them. Use this to confirm attribution or rights before relying on a work, since search results carry only a summary. It can also go deeper on the artist: for some Cleveland works `artistBiography` holds the museum's account of their life.\n\n" +
      "Rights come back in two fields: `isPublicDomain` is a boolean and is only set when the source states it outright, while `license` carries the source's own wording (e.g. 'CC0', 'CC BY-NC-SA', 'In copyright'). Prefer `license` when advising on reuse — an absent `isPublicDomain` means unknown, not free. `licenseName` is a short name for the image's rights.\n\n" +
      "`citation` holds two ready-made credits, `tasl` and `credit`. Copy them exactly; do not reword or fill in missing parts. For other styles use format_citation.",
    inputSchema: {
      source: sourceEnum.describe("The museum source the artwork belongs to."),
      id: z.string().min(1).describe("The provider-native artwork id from search results."),
    },
  },
  async ({ source, id }) => {
    const provider = getProvider(source);
    if (!provider) return errorResult(`Unknown source '${source}'.`);
    if (!provider.isAvailable())
      return errorResult(`Source '${source}' is not available (missing API key?).`);
    try {
      const work = await provider.getArtwork(id);
      return textResult({
        ...work,
        citation: { tasl: cite(work, "tasl"), credit: cite(work, "credit") },
      });
    } catch (err) {
      return errorResult(
        `Failed to fetch ${source}/${id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  },
);

// --- format_citation --------------------------------------------------------
/** What to give when no style is asked for. */
const USUAL_STYLES: CitationStyle[] = ["tasl", "credit", "markdown"];

server.registerTool(
  "format_citation",
  {
    title: "Cite an artwork",
    description:
      "Format a copy-and-paste citation for one artwork, by its source and id. Styles: 'tasl' (artist, date, title, source and licence with links, for captions), 'credit' (the museum's own credit line), 'markdown' (Kim's house format, a mix of APA and Harvard with names in full), 'bibtex', and 'csl-json' (for Zotero and similar). Leave `style` out for the first three.\n\n" +
      "Give the citation exactly as returned, and pass on any note that follows it. Never fill in missing rights, dates or names yourself.",
    inputSchema: {
      source: sourceEnum.describe("The museum source the artwork belongs to."),
      id: z.string().min(1).describe("The provider-native artwork id from search results."),
      style: z.enum(CITATION_STYLES).optional().describe("Citation style."),
    },
  },
  async ({ source, id, style }) => {
    const provider = getProvider(source);
    if (!provider) return errorResult(`Unknown source '${source}'.`);
    if (!provider.isAvailable())
      return errorResult(`Source '${source}' is not available (missing API key?).`);
    try {
      const work = await provider.getArtwork(id);
      const styles = style ? [style] : USUAL_STYLES;
      const citations = styles.map((s) => (style ? cite(work, s) : `${s}:\n${cite(work, s)}`));
      const notes = new Set(styles.flatMap((s) => citationNotes(work, s)));
      const text = [...citations, ...[...notes].map((n) => `Note: ${n}`)].join("\n\n");
      return { content: [{ type: "text" as const, text }] };
    } catch (err) {
      return errorResult(
        `Failed to cite ${source}/${id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  },
);

// --- get_artist -------------------------------------------------------------
server.registerTool(
  "get_artist",
  {
    title: "Look up an artist",
    description:
      "Look up one artist in Wikidata and Getty's Union List of Artist Names (ULAN): summary, biography, birth and death, nationality, roles, movements, teachers, students, family, patrons and other names. Give a name, a wikidataId or a ulanId.\n\n" +
      "If several people match a name, you get `candidates` instead: ask the user which one, or pick only when their question makes it plain, then call again with that wikidataId.\n\n" +
      "Fields hold each source's answer separately. Where `wikidata` and `ulan` differ, say so rather than merging them. Relationships are passed on as recorded and can be wrong, so question any that looks impossible.",
    inputSchema: {
      name: z.string().min(1).optional().describe("The artist's name, e.g. 'Henri Matisse'."),
      wikidataId: z.string().regex(/^Q\d+$/).optional().describe("Wikidata item id."),
      ulanId: z.string().regex(/^\d+$/).optional().describe("ULAN id, e.g. '500017300'."),
    },
  },
  async ({ name, wikidataId, ulanId }) => {
    if (!name && !wikidataId && !ulanId) return errorResult("Give a name, a wikidataId or a ulanId.");
    try {
      return textResult(await getArtist({ name, wikidataId, ulanId }));
    } catch (err) {
      return errorResult(`Failed to look up the artist: ${err instanceof Error ? err.message : String(err)}`);
    }
  },
);

// --- get_artwork_image ------------------------------------------------------
server.registerTool(
  "get_artwork_image",
  {
    title: "Get artwork image",
    description:
      "Download the image for a single artwork (by source and id) and return it so it can actually be viewed, plus a caption with a citation, the museum's credit and the image rights. Always show the citation and rights with the image, exactly as given. Use this whenever the user wants to see a work, or when you need to judge what a work actually depicts rather than trusting its title.\n\n" +
      "Not every record has an image; if one cannot be fetched, give the museumUrl from search results instead.\n\nMAKING A WEB PAGE OR HTML FILE: do not assume an imageUrl will load there. The Art Institute of Chicago ('artic') blocks images linked from any other page, though this tool can fetch them. For 'artic', put the image data this tool returns inside the file (a data: URL). If you cannot save that data, say so and link to the museumUrl; do not leave a picture that will show blank.",
    inputSchema: {
      source: sourceEnum.describe("The museum source the artwork belongs to."),
      id: z.string().min(1).describe("The provider-native artwork id from search results."),
    },
  },
  async ({ source, id }) => {
    const provider = getProvider(source);
    if (!provider) return errorResult(`Unknown source '${source}'.`);
    if (!provider.isAvailable())
      return errorResult(`Source '${source}' is not available (missing API key?).`);

    let artwork;
    try {
      artwork = await provider.getArtwork(id);
    } catch (err) {
      return errorResult(
        `Failed to fetch ${source}/${id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const url = artwork.imageUrl ?? artwork.thumbnailUrl;
    if (!url) {
      return errorResult(
        `No image available for ${source}/${id} ("${artwork.title}").`,
      );
    }

    try {
      const { base64, mimeType } = await fetchImage(url);
      // Credit and licence travel with the image, so a reused image keeps them.
      const caption = [
        [artwork.title, artwork.artist, artwork.date].filter(Boolean).join(" — "),
        `Citation (markdown): ${cite(artwork, "tasl")}`,
        `Credit: ${cite(artwork, "credit")}`,
        `Rights: ${artwork.license ?? artwork.licenseName ?? "not stated by the museum"}`,
        artwork.museumUrl,
      ]
        .filter(Boolean)
        .join("\n");
      return {
        content: [
          { type: "text" as const, text: caption || `${source}/${id}` },
          { type: "image" as const, data: base64, mimeType },
        ],
      };
    } catch (err) {
      return errorResult(
        `Failed to download image for ${source}/${id}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stderr is safe for logging; stdout is reserved for the MCP protocol.
  console.error("art-mcp server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error starting art-mcp:", err);
  process.exit(1);
});
