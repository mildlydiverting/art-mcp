# Handover

Last updated: 2026-12-28

**2026-12-26:** the whole branch chain up to `add-mds` is now merged into `main`. Start new
work from `main`. What to build next: `PLAN-art-mcp-development.md` in the dev notes.

## What this is

Kim's fork of `puf3zin/art-mcp`: an MCP server that searches museum
collections. Fork is `mildlydiverting/art-mcp` (remote `origin`); the original
is remote `upstream`.

## Layout

- `src/providers/*.ts`: one file per museum source. `index.ts` lists them all.
- `src/lib/`: shared helpers (HTTP, throttle, images, IIIF, concurrency). All museum
  requests must go through `http.ts`, which queues them per server (`throttle.ts`).
  For a new source, check its published limit and add it there if the default
  (3 at once, 5 a second) does not suit.
- `src/scripts/smoke.ts`: live smoke test. Run with `npm run smoke`.
- `src/scripts/smoke-issue.ts`: decides when the weekly check (`smoke.yml`) opens,
  updates or closes its one GitHub issue. `test.yml` runs the offline tests on every push.
  Both need Actions and Issues switched on in the fork's GitHub settings.
- `manifest.json` + `scripts/build-mcpb.mjs`: the Claude Desktop bundle.
  `npm run build:mcpb` writes `art-mcp.mcpb` (git-ignored; attach it to a
  release). `test/manifest.test.ts` fails if the manifest's version, tools or
  API keys drift from the code, so update the manifest when any of those
  change.
- Releases come from this fork (`mildlydiverting/art-mcp`), not upstream:
  Lucas hasn't responded to PRs. The manifest, package.json and User-Agent
  point here; Lucas stays credited as a contributor (MIT notice in LICENSE).
- README `## Privacy` lists each source's privacy policy under a `### \`id\``
  header; the manifest's `privacy_policies` links to it. A new source needs an
  entry there, or `test/manifest.test.ts` fails.
- `RIGHTS.md` is the public record of each source's terms and rights. A new source
  needs a row, or `test/rights.test.ts` fails. The dev notes show the same file through
  a symlink (`art-mcp-notes/RIGHTS-art-mcp.md`), so there is one copy to edit.
- `test/*.test.ts`: offline unit tests (Node's test runner, local servers). Run
  with `npm test`.
- `.env.example`: shows which API keys exist.

## Sources (24)

Keyless: `met`, `artic`, `cleveland`, `rijksmuseum`, `nationalgallery`,
`whitney`, `smk`, `risd`, `getty`, `vam`, `japansearch`, `puam`, `wellcome`,
`wellcome-library`, `nasa`, `wikidata`.
Need a key in `.env`: `harvard` (`HARVARD_API_KEY`), `smithsonian`
(`SMITHSONIAN_API_KEY`), `tepapa` (`TEPAPA_API_KEY`), `europeana` and
`europeana-archives` (both `EUROPEANA_API_KEY`), `parismusees`
(`PARISMUSEES_API_KEY`), `fng` (`FNG_API_KEY`), `mds` (`MUSEUMDATASERVICE_API_KEY`). A source with no key is
skipped, not an error.

`europeana-archives` and `wellcome-library` (library and archive material) are
**only searched when named**: `all` skips them. It uses the optional `Provider.onlyWhenNamed` flag.

## Fixes (2026-11-04/05)

All three are on `main` in the fork and sent upstream as separate PRs.

1. **Met search.** The Met retired `/v1/search` on 2026-10-01 (410 Gone).
   Search now uses `/v1.1/search` with a `limit`. `/objects/{id}` is still v1.
   Upstream: https://github.com/puf3zin/art-mcp/pull/2
2. **Cooper Hewitt links** (`smithsonian.ts`). `record_link` for CHNDM records
   points at a retired site that redirects to a generic page. Links are now
   `https://www.si.edu/object/<slug>:<record_ID>`; the slug is cosmetic.
   Checked in the app with the Giani drawings, accented and Chinese titles.
3. **Image size and timeouts.** `get_artwork_image` was fetching originals
   (12MB for a Smithsonian drawing), which overran Claude Desktop's 60s wait.
   Met and Smithsonian `imageUrl` are now web-sized; the original is
   `fullImageUrl` on `get_artwork`. The HTTP timeout now covers the response
   body (it used to stop at headers). Other sources were already bounded.

Not yet checked: Smithsonian links for units other than CHNDM (one per
`record_link` host), and the `edanmdm-` fallback in the Cooper Hewitt fix,
which assumes a record ID format that has not been confirmed.

### Cooper Hewitt link fix (2026-11-04)

Cooper Hewitt (`CHNDM`) links from the Smithsonian source went to a generic page. `museumUrlOf()` in `src/providers/smithsonian.ts` now builds `https://www.si.edu/object/<slug>:<record_ID>` for those records (the slug is ignored; the record ID does the lookup). `record_ID` was added to `EdanRow`. Build is clean; `npm run smoke` shows only the Art Institute of Chicago 403.

## ToDo

- [x] Giani pair (`chndm_1901-39-497` and `-498`): `get_artwork` links carry the matching record IDs (2026-11-06). Not opened in a browser.
- [ ] `search_artworks` returns the fixed link, not only `get_artwork`.
- [ ] A title with accents or punctuation; an empty title (slug falls back to `object`).
- [ ] One link per other Smithsonian host, to confirm they are unchanged (hosts listed in the provider note).
- [ ] The fallback when `record_ID` is missing. It strips `edanmdm-` from `row.id`, but the ids seen are `ld1-...`.
- [ ] The concurrent image-call problem: re-test on `main` to see whether it predates this change.

**Git: check before committing**

- Run `git branch` and `git status`: it isn't known which branch the edit was made on. Before this work `main` was one commit ahead of `origin/main`; the branches `add-new-apis` and `fix-cooper-hewitt-links` (suggested) exist or were proposed.
- Keep the fix on its own branch from `upstream/main` so it can go upstream as a standalone PR.
- `git diff` should show only `src/providers/smithsonian.ts`: no `dist` files, no keys.

**Not investigated**

- Smithsonian lookups by accession number (`chndm_1901-39-497`) return not found; `edanmdm:chndm_1901-39-497` works. Results show the `ld1-...` ID.
- Art Institute of Chicago 403: fixed by sending its documented `AIC-User-Agent`
  header (`src/lib/http.ts`, `fix/artic-user-agent`). Without it Cloudflare
  challenges the API and the images.
- `npm audit` reports 9 vulnerabilities (1 critical). `npm audit --omit=dev` shows only those in shipped code.
- npm warns that `esbuild` and `fsevents` have unapproved install scripts. The build works regardless.

**Next**

1. Finish the checks above.
2. Commit the fix on its own branch; consider a PR to upstream.
3. Start on new sources, using the Status column in the dev-notes survey and the key checklist in `keys-in-keychain.md` (section 8).

## Providers added (2026-11-07/08)

Branch chain, each on top of the last, 
`add-new-apis` (National Gallery, London) → `add-whitney` → `add-smk` →
`add-europeana` → `add-risd`, then `use-linkedart-js` → `add-getty` (cut from
`add-risd`). All pushed to the fork `origin`, none sent upstream. Dev notes for each are in
`/Users/kimplowright/Development/_development-notes/art-mcp/`.

- **National Gallery, London** (`nationalgallery`): Elasticsearch POST; IIIF
  v3 images (`full/max`, `full/200,`; a fixed width above the original needs `^`).
  Uses `creation.attribution` so "workshop of" is not credited to the master.
- **Whitney** (`whitney`): Ransack filters, no free text, so each query word
  becomes a per-field filter. Search is metadata plus images.
- **SMK, National Gallery of Denmark** (`smk`): REST plus IIIF v2. Artist is
  built from `production[]` to keep "copy after" and "follower of". Many
  records (mostly prints and drawings) have no image.
- **Europeana** (`europeana`, `europeana-archives`): aggregator, so results
  overlap museums we search directly. Key sent in the `X-Api-Key` header. Many
  records lack a maker. Thumbnail service gives 200px and 400px only.

Searches by one query string only. The shared filters and content types plan is
in `plan-facets-and-content-types.md` (dev notes); nothing built, awaiting
Kim's decisions.

## Paris Musées (2026-11-19)

Branch `add-parismusees`, cut from `main`. `parismusees`, key
`PARISMUSEES_API_KEY` (Keychain), sent in an `auth-token` header.

- GraphQL on Drupal (`https://apicollections.parismusees.paris.fr/graphql`).
  Search is `searchAPISearch` on index `collections`, filtered with
  `type_contenu_chaine_s = oeuvre`; detail is `nodeById` with the `fieldCartel*`
  label strings. One request each: the public quota is 1,000 a day.
- Rights per image: `fieldImageLibre` true (`fieldImageDroits` "CC0 Paris
  Musées / …"), false or null. Only free images get `imageUrl` and a licence.
  `license` is the museum's statement verbatim, never shortened to "CC0" (a
  qualified statement must not read as plain CC0). A live survey of 4,237 free
  images found every statement starting `CC0`, with 34 spellings; the stricter
  open-museum-mcp gate matches them exactly (PR #215).
- `fieldMediaImage` is null on the public API, so no derivatives: `imageUrl`
  is the ~3MB original from the public website.
- Boolean conditions in `searchAPISearch` ignore `false`; filter in code.
- Probe scripts, schema introspection and sample responses are in the dev
  notes, `art-mcp-notes/clippings/parismusees/`.
- The index can return one artwork several times ("Lavacourt" gave 226737
  three times), so search fetches 3x the limit and de-duplicates.
- Checked live 2026-11-19: search, detail, image (3MB, 6s). Query variables
  work. `conjunction: "AND"` narrows multi-word searches ("Carnavalet
  enseigne": 149 results with it, 19,465 without).
- The server sometimes returns a bare 500 for a valid request that succeeds
  when repeated. open-museum-mcp retries once; this provider does not.

## Wellcome Collection (2026-11-26)

Branch `add-wellcome`, cut from `add-parismusees` (so it carries Paris Musées and
the key-safety fix). Keyless Catalogue API,
`https://api.wellcomecollection.org/catalogue/v2/works`.

- Two sources, one adapter (`src/providers/wellcome.ts`), split by `workType` id:
  `wellcome` = Pictures, Digital Images, Ephemera, Manuscripts, Videos, Film,
  Audio, 3-D Objects, Maps, Music; `wellcome-library` = Books, E-books, Journals,
  E-journals, Archives and manuscripts, Born-digital archives, dissertations,
  CD-Roms (named only). A format Wellcome adds later is in neither list.
- **No licence filter** (Kim's decision: this fork is for curiosity, not a
  CC0-only reuse tool). Every detail carries `license` (Wellcome's label plus
  URL) and `creditLine` ("Source: Wellcome Collection, <reference number>").
  `isPublicDomain` only for the Public Domain Mark.
- Rights come from the IIIF image location, else the IIIF manifest (film,
  audio, books). Access status `open-with-advisory` puts a content advisory
  first in the description; statuses other than open/advisory (login needed)
  give no image URLs.
- `imageUrl` is IIIF `full/843,`; `fullImageUrl` is `full/full`. Thumbnail is
  Wellcome's own, kept as given.
- Medium = genres; dimensions = `physicalDescription`; department = format.
- Counts on 2026-11-26: 1.14M works; 82k with a IIIF image (48k Pictures,
  25k Digital Images, 9k archives, 27 objects). Henry Wellcome's objects are on
  loan to the Science Museum since 1976 (possible future source).
- Offline tests: `test/wellcome.test.ts` (7, local stand-in server). Passed when
  compiled with tsc and run with `node --test`; not yet run with `npm test` on
  the Mac, and **not yet checked live** (`npm run smoke`, queries "Gillray" and
  "Culpeper herbal").
- Also on this branch: `get_artwork_image` captions now carry credit line,
  licence and museum link, for every source (own commit, can be cherry-picked).

## Princeton University Art Museum (2026-12-01)

Branch `add-puam`, cut from `add-mcpb`. `puam`, keyless JSON API at
`https://data.artmuseum.princeton.edu` (docs: `Princeton-University-Art-Museum/puam-api-docs`).
Adapter `src/providers/puam.ts`, tests `test/puam.test.ts` (13, local stand-in server).

- Search: `/search?q=&type=artobjects&size=`; hits are tombstones. Detail: `/objects/{id}`.
  `get_artwork` takes the numeric id or an object number (`x1954-13`, found by phrase search).
- Query syntax characters are replaced by spaces (the box is Lucene).
- **No rights field in the API.** `license` points to the museum's image-use page; nothing is
  called public domain. Search results carry a thumbnail only; detail drops all image URLs when
  `nowebuse` is "True", `restrictions` is set, or the primary media is restricted.
- Images: IIIF 3 (level 2) at `media.artmuseum.princeton.edu`. The image id is an inventory number
  (`INV10309`), so build from `primaryimage`, never the object number. `imageUrl` is `full/max`, as in
  the museum's manifest at `data.artmuseum.princeton.edu/iiif/objects/{id}` (object 16508: 698 x 843);
  thumbnail is `full/!200,200`. No `fullImageUrl`. Page links: `/art/collections/objects/{id}`.
- **Not checked live.** The shell had no network, and the browser pane refused the image host.
  Run `npm run smoke` and check the `puam` image step (is `full/max` a sensible size for every
  object, not just 16508?). Also unchecked: how a multi-word query behaves (one test, "monet water
  lilies", gave 1 hit).
- No privacy policy of the museum's own was found; README links the University notice.

## Museum Data Service (2026-12-08)

Branch `add-mds`, cut from `add-puam`. `mds`, key `MUSEUMDATASERVICE_API_KEY` (Keychain,
the Search API key), sent as a Bearer header. Adapter `src/providers/mds.ts`, tests
`test/mds.test.ts`. Included in `all`.

- `/search?q=&size=` returns summaries with no image links, so search has no thumbnails.
  `/get?pid=` returns Spectrum units. No `data` key when nothing matches.
- `data_use_licence` covers the record data only. Terms ask for credit to museum and MDS:
  https://museumdata.uk/using-data/search-api-terms-and-fair-use-guidance/
- `current_reproduction_location` may be an image file or a web page. Only image file
  extensions are used; V&A IIIF thumbnails are requested larger.
- Probe script and saved responses: dev notes `art-mcp-notes/clippings/mds/`. Only two
  full records were sampled (V&A, Clifton Suspension Bridge Museum).
- Offline tests passed compiled with tsc under `node --test` (50 of 50). Not yet run with
  `npm test` on the Mac.
- Checked live 2026-12-08 with `npm run smoke`: search, detail and image pass. 21 passed;
  `smk` search failed once with "fetch failed" (untouched by this branch).

## Finnish National Gallery (2027-01-01)

Branch `add-finnish-gallery`, cut from `main` (0.3.8), version 0.3.11 (0.3.9 and 0.3.10 are the
held Albert-Kahn and Science Museum branches). `fng`, key `FNG_API_KEY` in an `x-api-key`
header. Adapter `src/providers/fng.ts`, tests `test/fng.test.ts`.

- `POST /api/v1/search` (max 200 results, no paging) and `GET /api/v1/objects` (a dump of
  everything, about 30 MB compressed, no key). **No request for one object.** `get_artwork`
  uses records kept from earlier searches, else searches for the id or inventory number.
- robots.txt allows `/api/` and `/media-assets/`, with `Crawl-delay: 5`: one request at a
  time, five seconds apart.
- In the dump on 2027-01-01: 89,416 records, 55,419 images, every image licensed `CC0`.
- Checked live 2027-01-01 (Kim, `npm run smoke -- fng`): search, detail and image pass.
- **Still unchecked:** whether `searchTerms` finds an object id or inventory number (the smoke
  test reads detail from its own search, so it does not show this; if it does not,
  `get_artwork` works only after a search); how several words are treated; artists' names
  against titles.

## Known source problems

- **Cloudflare bot challenges (403 with `cf-mitigated: challenge`)** block:
  Auckland Museum, Museums Victoria, Library of Congress. Not worked around;
  worth rereading each one's docs for a required identification header (the
  Art Institute of Chicago turned out to need one). Auckland's API docs are in
  the dev notes `clippings/`.
- **Cloudflare, tested again 2026-11-09:** Auckland and the Library of Congress
  are still challenged from Kim's phone hotspot, so it is not her home network.
- **RISD Museum** (`risd`, built): the search endpoint works, but real responses
  carry no image URLs despite the docs listing `images`. Metadata-only, and the
  smoke test skips its image step.
- **Getty Museum** (`getty`, built): the API cannot list or search, so search is
  SPARQL (title and maker, then one summary query, 3-4s). Matching makers across
  all works in one query takes 25s+, so find the person first. A full record is
  about 440KB and is fetched only for detail. Words must all match in a title or
  in a maker name, so "van gogh irises" finds nothing.
  The endpoint has bad spells (401 for everyone from 2026-10-12; timeouts on
  2026-12-27, then recovered). Each query gets 15s, then a "try again later" error.
  Getty's website has a faster search, but it is undocumented: decided 2026-12-27
  not to use it.
  Images need `^843,`: Getty refuses to enlarge a small original without the `^`.
- **Linked Art:** `@thegetty/linkedart.js` is a dependency (no bundled types, so
  `src/linkedart.d.ts` declares the helpers used). Rijksmuseum uses it for titles
  and accession numbers, checked identical to a saved baseline. Beware: its
  `getPrimaryName`/`getPrimaryNames` return the text "Unknown (<id>)" when nothing
  matches; use `getValuesByClassification` where a miss must be empty.
- Harvard image fetches occasionally time out at 30s; search and detail are fine.

- **Citations** (`src/lib/citation.ts`, tool `format_citation`): formats agreed with Kim
  2026-12-27. `tasl` is author (date) title - source, licence. `markdown` is her house mix
  of APA and Harvard, named as in md-books-mcp. Never guess rights, and never guess a
  surname: names are inverted only when the museum marks the surname. A new source should
  set `licenseName`, `licenseUrl`, `accessionNumber`, and `makers` if it has sort names; a
  single museum also needs a row in `HOLDERS`. Harvard, APA and Chicago are still to come,
  through Citation.js and official `.csl` files, never hand-written.

## Saved test data (plan, agreed 2026-11-22)

Goal: tests that run without the live APIs, so a change to our code can be
checked offline and in CI. The weekly live check stays, to catch museums
changing their APIs.

Approach: record and replay at the `fetch` seam. Every provider fetches
through `request()` in `src/lib/http.ts`, so providers need no changes.

1. **Runner.** Vitest (as in open-museum-mcp): runs TypeScript directly.
   Add `"test": "vitest run"`. Keep Node 18 support in mind when picking the
   Vitest version, or decide to raise `engines`.
2. **Record.** `src/scripts/record-fixtures.ts` (excluded from the package
   like `smoke.ts`). Runs a list of cases (source, `search` query or
   `getArtwork` ID) against the live APIs with keys from Keychain, and saves
   each response to `test/fixtures/<source>/<case>.json`, with the request
   URL alongside. Strip API keys from URLs and bodies before saving (some
   responses carry the key in `next` links); fail if a known key value is
   still present.
3. **Replay.** A test helper stubs `globalThis.fetch` and returns the saved
   body for each URL, matched with the key parameters removed. An unmatched
   URL fails the test with the URL in the message: no silent network calls.
4. **Assert.** Per provider, call `search` / `getArtwork` and check the
   normalised result: title, artist, dates, museum link, image URL, licence.
   Check exact strings for names with diacritics and CJK.
5. **Cases.** Start from the record fixtures and names in the dev note
   `art-mcp-notes/test-fixtures.md` (QIDs and ULAN IDs added 2026-11-22).
   At least one search and one detail per provider. Include known edge cases:
   Smithsonian `edanmdm:` prefix and unprefixed 404; Cooper Hewitt link;
   Wikidata label edge cases (Dürer has no `@en` label, Portinari's English
   label drops the circumflex, Mu Xin is labelled "Muxin").
6. **Images.** `get_artwork_image` fetches binary data. Replay those with a
   tiny placeholder image, or leave them to the smoke test. Decide when
   building.
7. **Re-recording.** Fixtures are a snapshot. Re-record a provider only when
   its test fails because the museum changed, and review the diff.

Order: runner and replay helper with one provider (SMK, no key needed), then
the rest one commit per provider. Build on its own branch from `main`.

## Next

The plan, with a checklist, is in Kim's vault: `art-mcp-notes/PLAN-art-mcp-development.md`.
As of 2026-12-27 (version 0.3.3), in order:

1. **Each museum's preferred credit wording.** Done on `feat/credit-wording` (0.3.4, waiting
   for Kim to try the bundle, then merge): `imageCredit` now set for V&A, Princeton, Chicago
   (the caption it requests), Paris Musées and Japan Search; Museum Data Service's credit now
   ends with the record-data licence. Wording and page links are in the "Credit wording"
   section of `RIGHTS.md`. **Still to check on the page:** Cleveland (its FAQ answer did not
   load), Wikidata/Commons (page did not load). Te Papa: `imageCredit` is the item's `caption`
   (it asks for this as best practice); what the caption holds is undocumented, so check one
   live record. Wording was read through a page-summary tool, so confirm the
   marked (†) lines. The test runner's esbuild is a Mac build: tests were run by compiling
   with `tsc` and `node --test` (104 pass); Kim should run `npm test` on the Mac.
**Cleveland API 5.0** (`feat/cleveland-biography`, 0.3.5, cut from `feat/credit-wording`):
nothing broke. Search now asks for fewer fields, and `get_artwork` returns `artistBiography`
where Cleveland has one. Other sources have no biography yet. `search_artworks` now has two modes
for every source: `records` (default, images not needed) and `with_images`. Cleveland's
`has_image=1` also limits results to CC0. `risd` and `mds` return nothing in `with_images`.

**Artist lookup** (`get_artist`, same branch): Wikidata and Getty ULAN, each source's answer kept separate.

**Medium in search** (`feat/medium-in-search`, 0.3.6, cut from `feat/cleveland-biography`, so it carries
everything above): 15 sources now give `medium` in search results, with no extra requests. `vam`, `getty`,
`europeana` (both), `parismusees`, `mds` and `wikidata` still give it only in `get_artwork`. The search tool
description also says to query Paris Musées in French. Offline tests pass (compiled with `tsc`, `node --test`).
Live, only the Cleveland and Wellcome requests were tried: run the smoke test for the rest.

**NASA** (`add-nasa`, 0.3.7, cut from `feat/medium-in-search`): `src/providers/nasa.ts`, keyless, included in
`all`. Record shapes were checked live in a browser on 2026-12-28, but the built provider has not been run live:
use the smoke test. There is no rights field, so copyright notices are read from the credits and description.
`date_created` can be a release date; Goddard's 2017 bulk upload gets no date.

**Chicago images in HTML files** (`fix/chicago-image-advice`, 0.3.8, cut from `feat/medium-in-search`):
`get_artwork_image` works for `artic`, but its description still said those images usually fail. Corrected.
Chicago does refuse its images when another web page or a local file links to them (tested in a browser,
2026-12-29), so the description now says to put the image data inside the file.

**Yale is parked.** Confirmed 2026-12-29: LUX's own settings (`https://lux.collections.yale.edu/env`) have
`useWafChallenge: true`, and a plain search request got `202`, `x-amzn-waf-action: challenge` and an empty
body. Yale's `lux-frontend` README says non-browser research clients need a separate, authenticated option,
so the route is to ask Yale. The alternative is a bundled, harvested index. `luxy` uses the same public
API. art-mcp's own request has not been tried.

**Needs Kim** (also in the plan note, section 1):

- [ ] Run `npm test` and the smoke test on the Mac, then try the 0.3.6 bundle in Claude Desktop. It holds
  all three unmerged branches, so merging `feat/medium-in-search` merges the lot.
- [ ] Te Papa: look at one live record's `caption`. If it repeats the credit line or runs long, remove the line in `tepapa.ts`.
- [ ] Cleveland: read the answer to "Do open access artworks require citations?" on its open access page.
- [ ] Wikidata and Commons: read the Commons reuse page (it did not load).
- [ ] Check the † lines in `RIGHTS.md` (Paris Musées section 1.3.1.a, Te Papa website wording) on the pages.
- [ ] Decide where Chicago's requested caption goes: after the donor line (now) or first.

2. **Harvard, APA and Chicago citations**, through Citation.js 0.9 and the official `.csl`
   files in `~/Development/md-books-mcp/csl` (ask Kim for folder access). Feed them the
   CSL-JSON that `toCsl()` already makes. `npm install` must be run by Kim.
3. **Saved museum responses as test data**, one source at a time, starting with SMK.
4. **Yale Center for British Art**, then the rest of the source list in the plan.

How Kim likes to work: a branch per change, tests, then she tries the bundle in Claude
Desktop before it is merged. She pushes. Raise the version for every build she will install,
and delete branches once merged. Keep `fix/artic-user-agent`, `fix/met-search-v1.1` and the
two `pr/` branches: they are for Lucas's repo.

## Running locally

- Keys live in the macOS Keychain. Run with them via
  `~/bin/mcp-keychain.sh HARVARD_API_KEY SMITHSONIAN_API_KEY TEPAPA_API_KEY EUROPEANA_API_KEY PARISMUSEES_API_KEY MUSEUMDATASERVICE_API_KEY FNG_API_KEY -- npm run smoke`
- Claude Desktop runs `dist/index.js`: `npm run build`, then Cmd+Q and reopen.
- **Always run the smoke test through the wrapper.** A bare `npm run smoke` has no keys, so
  `harvard`, `smithsonian`, `tepapa`, `europeana` (both) and `parismusees` show ⏭️ skipped
  ("API key not configured"), which looks like failure but isn't. With the wrapper all sources
  pass (checked 2026-12-06, including `puam`). Click **Always Allow** at the first Keychain prompt.
- Never print API responses unfiltered; some include the key in `next` links.

## Gotchas

- Run `npm install` before `npx tsc --noEmit`; `node_modules` may be missing.
- Don't commit `package-lock.json` changes that `npm install` makes by accident.
- Keep PR branches off `main`: branch from `upstream/main` so only the fix goes
  upstream. This fork's `main` may carry commits upstream doesn't want.
- Other sources may break the same way the Met did. Run `npm run smoke` to
  check them (it makes live calls).
- Rebuild and restart the MCP server after changes, or the client keeps
  running old code.
- A provider that sends an API key must pass it as `secret` to `getJson` or
  `postJson`. That refuses redirects (fetch would resend a custom key header
  to the new host) and redacts the key from errors. Same hardening as
  open-museum-mcp PR #229.
- `fix/key-safety` is based on this fork's `main`, not `upstream/main`: it
  touches Europeana and the `http.ts` timeout fix, which upstream doesn't
  have yet.

## Kim's preferences

British English. Short, structured answers. Ask one question at a time. Get
approval before significant rewrites or new files over ~50 lines.
