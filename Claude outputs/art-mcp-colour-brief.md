# Brief: colour search for art-mcp

Repo: `mildlydiverting/art-mcp` (local: `~/Development/_third-party/art-mcp`). Read `HANDOFF.md` first.

## Goal

Let `search_artworks` find and rank works by colour. Example target: *"joy", in hot pinks*.

Colour should work as a filter on top of a keyword search, and, where a source supports it, on its own.

## Why now

- art-mcp is keyword-only. Nothing in `Artwork` or `ArtworkDetail` (`src/types.ts`) carries colour.
- Open Museum already has colour search, but it is switched off in Kim's setup. Its extractor needs the optional `sharp` library, and the `.mcpb` build is native-free. Result: `color` and `color_family` return zero hits.
- **Lesson to carry over:** avoid native dependencies, so colour keeps working in the `.mcpb` bundle.

## Decisions already made (Kim, 1 Dec 2026)

- Build it inside art-mcp, not by depending on Open Museum.
- Use extraction, and use best judgement on the details.

## Free colour data (use first, no extraction needed)

| Source | What it gives | Status |
|---|---|---|
| SMK | `colors[]` hex array, `suggested_bg_color` | Confirmed live. The search field list (`SEARCH_FIELDS` in `providers/smk.ts`) is restricted, so add the fields. |
| Harvard Art Museums | per-image `colors` (hex, percent, hue, css3) and a `color` filter on `/object` | Per [API docs](https://github.com/harvardartmuseums/api-docs/blob/master/sections/object.md). Verify. |
| Europeana | `colourpalette` filter (hex) and an `image_colour` facet | Per [Europeana Pro](https://pro.europeana.eu/post/new-media-search-methods-in-the-europeana-api). Verify. |
| Art Institute of Chicago | possibly a `color` field | Unconfirmed. Check the live API. |
| Others | none found | Extract from the thumbnail. |

## Design (best judgement; challenge it if the code says otherwise)

1. **Types.** Add optional `colours?: { hex: string; weight?: number }[]`, `swatches?` (Vibrant, DarkVibrant, LightVibrant, Muted, DarkMuted, LightMuted) and `colourOrigin?: "museum" | "extracted"`. Museum palettes and extracted ones differ in quality, so keep the origin visible.
2. **Extraction module** at `src/lib/colour/`. Reuse Kim's Arena Palette approach:
   - Color Thief v3: base palette plus semantic swatches via `getSwatchesSync` (notes: `arena-palette-v2-build-plan.md`).
   - culori for OKLCH and ΔE (`differenceCiede2000`).
   - **Check first** whether Color Thief's Node path needs `sharp`. If it does, decode with a pure-JS decoder (jpeg-js, pngjs or similar) and pass pixels in. No native dependencies.
   - Reuse `fetchImage` in `src/lib/image.ts`. Use thumbnails, not full images.
3. **Matching.** Compare in Lab or OKLCH using CIEDE2000. Weight by coverage. Also test the Vibrant swatch, so accent pinks match even when pink is not the dominant colour. Same approach as the [Unsplash write-up](https://unsplash.com/blog/building-a-way-to-search-photos-by-colour/), clipped in the vault as `_inbox/Building a way to search photos by colour.md`.
4. **Tool surface.** Add to `search_artworks`:
   - `colour`: hex or a colour name (`"hot pink"`).
   - Optional `colours`: several colours, to match a palette (like Google's [Art Palette](https://artsexperiments.withgoogle.com/artpalette/), which matches a set of colours; Google does not publish its method).
   - Optional `colour_tolerance`.
   - Results report match distance and colour origin.
5. **Colour names.** Use a bundled local list (name to hex and back). Do not call color.pizza at runtime. Add a small "hot pink" style alias set.
6. **Mood to colour: do not build it.** Google's [Mood Palette](https://huggingface.co/spaces/google/mood-palette) embeds the mood text with EmbeddingGemma and ranks 32 named colours by cosine similarity ([source](https://huggingface.co/spaces/google/mood-palette/raw/main/app.py)). Our caller is already an LLM, so it can turn "joy" into hex codes itself. Describe this in the tool description. It also keeps the server free of models.
7. **Cache.** Prefer Node's built-in `node:sqlite` if the minimum Node version allows it, otherwise a JSON file cache. No native modules. Key by source + id + thumbnail URL. Store the palette, swatches and origin.
8. **Search strategy.**
   - Keyword search first, then colour re-rank. Extract only for the top N candidates (suggest 40–60) and cache them.
   - If `colour` is given with no query, use native colour filters where they exist (Europeana, Harvard) and say which sources were searched. Otherwise ask for a keyword. Do not fake it.
   - Do not block on slow sources. Report how many results were coloured.

## Not in scope

- A pre-built colour index of whole collections (possible later).
- Changing Open Museum.
- Any change to licence handling.

## Housekeeping (from HANDOFF.md)

- Keep `manifest.json` and the README tool docs in step; `test/manifest.test.ts` checks for drift.
- Update the README Privacy section: thumbnails are fetched for extraction, and nothing is sent anywhere else.
- Respect the provider host allowlist and the existing fetch limits.
- Add tests: colour maths, hex and name parsing, ranking with fixture palettes, and each provider's colour mapping.

## Acceptance checks

1. `search_artworks` with `query: "joy"`, `colour: "hot pink"` returns pink-leaning works, ranked, with palettes and origin shown.
2. SMK, Harvard and Europeana results carry museum-supplied colour with no image fetch.
3. A source with no colour data (e.g. the V&A) gets extracted colour, and is cached on the second run.
4. Works in the native-free `.mcpb` bundle.
5. Existing searches without `colour` behave exactly as before.

## Open question for Kim

Should the colour-only (no keyword) route ship in v1 or wait? Default: wait, and ship the re-rank first.

## Reference notes

- `/Users/kimplowright/Development/_development-notes/are.na-toolkit-notes/arena-palette-notes/` (the colour libraries note, `arena-palette-v2-build-plan.md`, `HANDOFF-arena-palette-v2.md`)
- Open Museum for comparison: `src/color/extract.ts`, `src/color/colorMath.ts`, `src/core/federation.ts`
