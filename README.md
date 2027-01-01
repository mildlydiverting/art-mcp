# art-mcp

[![Tests](https://github.com/mildlydiverting/art-mcp/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/mildlydiverting/art-mcp/actions/workflows/test.yml)
[![Museum alerts](https://img.shields.io/github/issues-search/mildlydiverting/art-mcp?query=is%3Aissue%20is%3Aopen%20label%3Amuseum-down&label=museum%20alerts&color=blue)](https://github.com/mildlydiverting/art-mcp/issues?q=is%3Aissue+label%3Amuseum-down)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

An [MCP](https://modelcontextprotocol.io) server for searching museum collections and viewing artwork images and metadata — right inside Claude (or any MCP client).

It works out of the box with sixteen sources that need **no API key**, and can pull in seven more if you provide free keys (six keys, since the two Europeana sources share one).

## Sources

| Source | `source` id | Strongest in | API key |
| --- | --- | --- | --- |
| The Metropolitan Museum of Art | `met` | Encyclopaedic | none |
| Art Institute of Chicago | `artic` | European & American | none |
| Cleveland Museum of Art | `cleveland` | European & American | none |
| Rijksmuseum | `rijksmuseum` | Dutch Golden Age | none |
| National Gallery, London | `nationalgallery` | European painting | none |
| Whitney Museum of American Art | `whitney` | American art, 20th–21st century | none |
| SMK, National Gallery of Denmark | `smk` | Danish and Nordic art, European painting | none |
| RISD Museum | `risd` | Design, decorative arts, prints, Asian art. **Metadata only: no images** | none |
| J. Paul Getty Museum | `getty` | European painting, drawings, photographs, manuscripts | none |
| Victoria and Albert Museum | `vam` | Chinese, Japanese, Korean, South & SE Asian, Islamic, African | none |
| Japan Search | `japansearch` | Japanese art, prints, manuscripts | none |
| Princeton University Art Museum | `puam` | Encyclopaedic: European and American art, prints and drawings, photographs, Asian art, ancient art | none |
| Wellcome Collection | `wellcome` | Medicine, health and the body: prints, drawings, photographs, ephemera, manuscripts, film, audio | none |
| Wellcome Collection, books and archives | `wellcome-library` | Books, journals and archives on medicine and its history. Searched only when named, never by `all` | none |
| NASA Image and Video Library | `nasa` | Space, Earth from above, flight: photographs, artist's concepts, film, audio | none |
| Wikidata / Wikimedia Commons | `wikidata` | Latin America and anywhere without a museum API | none |
| Harvard Art Museums | `harvard` | Encyclopaedic | free ([request one](https://docs.google.com/forms/d/1Fe1H4nOhFkrLpaeBpLAnSrIMYvcAxnYWm0IU9a6IkFA/viewform)) |
| Smithsonian Open Access | `smithsonian` | African, Asian, Indigenous American | free ([sign up](https://api.data.gov/signup/)) |
| Museum of New Zealand Te Papa Tongarewa | `tepapa` | Taonga Māori, Pacific Cultures | free ([register](https://data.tepapa.govt.nz/docs/register.html)) |
| Europeana | `europeana` | European museums, libraries and archives: paintings, prints, drawings, photographs | free ([get one](https://pro.europeana.eu/pages/get-api)) |
| Europeana, library and archive material | `europeana-archives` | Books, manuscripts, newspapers, audio, video, 3D. Searched only when named, never by `all` | same key as `europeana` |
| Paris Musées (14 City of Paris museums) | `parismusees` | Paris history, 19th-century French art, fashion, Victor Hugo, Balzac. **French only** | free ([create an account](https://apicollections.parismusees.paris.fr/)) |
| Museum Data Service | `mds` | Object records from UK museums: local and social history, everyday things, art. Few images | free ([request a Search API key](https://museumdata.uk/using-data/our-apis/)) |
| Finnish National Gallery | `fng` | Finnish art, Nordic and European painting, artists\' letters and archives | free ([sign in with GitHub](https://kokoelma.kansallisgalleria.fi/apikey/form)) |

### Looking beyond Europe and the United States

Most of the sources are Western institutions, which means non-Western art is mostly
visible only through a collecting museum's Asian or African department. `vam`,
`smithsonian`, `japansearch`, `tepapa` and `wikidata` address that directly, but the
coverage is uneven in ways worth knowing up front:

- **Asia is well served.** `vam` and `japansearch` are both keyless, and `smithsonian`
  adds the National Museum of Asian Art.
- **Africa** runs mainly through `smithsonian` (`unit_code:NMAfA`) and `vam`. There is no
  Africa-based institutional API to point at — [Digital Benin](https://digitalbenin.org)
  is the most significant African digital archive but publishes no public API, and the
  British Museum's SPARQL endpoint no longer resolves.
- **South America has no museum API at all.** Not one Latin American institution
  publishes a usable collections API. Brazil's federal museums run
  [Tainacan](https://tainacan.org/) as one WordPress site per museum with no central
  index and patchy images; Mexico's Mediateca INAH now redirects to a bare repository.
  So the region is covered by `smithsonian` (`unit_code:NMAI`, for Andean and Amazonian
  material) and by `wikidata`, which reaches Brazilian and Latin American painting
  through Wikimedia Commons. This is a real gap, not an oversight — worth revisiting as
  digitisation programmes there mature.

### Why there is no Google Arts & Culture source

It has no public read API. The only developer-facing programme, Large Scale Data, is a
pipeline for institutions to publish *into* the platform, and
`artsandculture.google.com/robots.txt` explicitly disallows `/api/*`, so the internal
endpoint is off-limits on both robots and terms-of-service grounds. Going direct to the
institutions that publish their own open data — which is what most of the sources above
are — gets the same collections without the problem.

### A note on Smithsonian

One adapter covers 21 museums, so narrowing helps. The API accepts Solr-style field
filters straight in the query string: `unit_code:NMAfA` (African Art), `unit_code:FSG`
(Freer and Sackler, Asian art), `unit_code:NMAI` (American Indian).

Write the filter as a plain `AND` term — `Nasca AND unit_code:NMAI`. Wrapping free text
and a field filter in parentheses makes EDAN drop the filter and match most of the
institution.

`DEMO_KEY` works for a first try but is capped at 10 requests/hour.

**NMAI is metadata-only in practice.** Its records are flagged as having images, but the
API returns no media for them — not in search results and not on the detail endpoint —
which is consistent with the museum's cultural protocols around Indigenous material. So
`unit_code:NMAI` is genuinely useful for finding and reading about Andean and Amazonian
works, and `get_artwork_image` will almost always come up empty for them. NMAfA and FSG
both serve images normally.

### A note on Japan Search

[Japan Search](https://jpsearch.go.jp/) is the National Diet Library's cross-sector
aggregator — national museums, university archives and prefectural collections behind one
index. It catalogs **in Japanese and has no English titles**, so query it in Japanese
(`北斎`, `浮世絵`) for decent recall. Results come back with `language: "ja"` and the
native title in `titleOriginal`; that is correct output, not a failure. It is also the
only source that reports a real per-object licence, which lands in `license`.

### A note on Wikidata

This is a fallback for regions no museum API reaches, not a curated catalogue. Metadata
quality varies far more per item than a museum's own records, and a search resolves the
keyword to an entity and then returns works *by* it — so it answers "Tarsila do Amaral"
well and a subject phrase badly. Images come from Wikimedia Commons.

### A note on Paris Musées

One adapter covers the City of Paris's 14 museums, including the Petit Palais,
Carnavalet, the Musée d'Art Moderne, Palais Galliera and the houses of Victor Hugo
and Balzac. Create an account at
[apicollections.parismusees.paris.fr](https://apicollections.parismusees.paris.fr/),
then add a token under *Mon compte* > *Modifier* > *Auth Tokens*.

- **French only.** Titles, labels and descriptions are in French, so query in French
  (`soleil couchant`, not `sunset`). Results come back with `language: "fr"`.
- **Rights are per image.** Every record has a thumbnail. Only images the museum
  marks as free (CC0) get a full-size `imageUrl` and `license: "CC0"`; the rest are
  thumbnail-only, and `get_artwork_image` returns the thumbnail.
- **Full images are originals,** about 3MB for a painting. The public API offers no
  medium size.
- **1,000 requests a day** on the public API. Each search and each `get_artwork` is
  one request; image downloads come from the public website and do not count.

### A note on the Princeton University Art Museum

The [Princeton University Art Museum](https://artmuseum.princeton.edu) publishes a keyless
[JSON API](https://github.com/Princeton-University-Art-Museum/puam-api-docs) (the docs say
authentication "may change in future versions").

- **Rights are not in the API.** There is no licence field, so `license` points to the
  museum's [image use statement](https://artmuseum.princeton.edu/collections/image-use-and-access)
  rather than naming a licence. Treat nothing as free to reuse without checking that page.
  `creditLine` carries the museum's credit line and any reproduction credit.
- **Withheld images stay withheld.** A record the museum marks "no web use", or restricts, gets
  no image URL, even though the museum's IIIF manifest would serve one. (Object 16508 is
  "Restricted" and its page says the image is not available for download.) Search results carry a
  small thumbnail only; `get_artwork` applies that check.
- Search takes plain keywords. Punctuation that the search box treats
  as an operator is dropped. `get_artwork` accepts the numeric id or an object number such as
  `x1954-13`.
- Images come from the museum's IIIF service at `full/max`, the size its own manifests use. There
  is no separate original, so no `fullImageUrl`. Page links use the museum's `/art/collections/objects/` form.

### A note on the Museum Data Service

The [Museum Data Service](https://museumdata.uk) gathers object records from UK museums. It
needs a free Search API key in `MUSEUMDATASERVICE_API_KEY`.

- **The licence covers the record data, not images.** It varies by museum (CC0, CC BY,
  CC BY-NC and others) and is reported in `license`. For commercial use, check each record.
- **Credit both.** `creditLine` names the museum and museumdata.uk, as the
  [API terms](https://museumdata.uk/using-data/search-api-terms-and-fair-use-guidance/) ask.
- **Images are patchy.** MDS holds none. Search results carry no thumbnails; `get_artwork`
  gives an image only when the record links an image file.

### A note on Wellcome Collection

[Wellcome Collection](https://wellcomecollection.org) is a London museum and library of
health and the human condition. Its [Catalogue API](https://developers.wellcomecollection.org/docs/catalogue)
needs no key. Two sources share one adapter:

- **`wellcome`** searches what you can look at or play: pictures and photographs,
  ephemera (posters, leaflets, trade cards), manuscripts, film, video, audio, maps and a
  few objects.
- **`wellcome-library`** searches books, journals and archives. They make up most of the
  catalogue, so they are searched only when named.
- **Rights are per item and always reported.** Images and recordings carry anything from
  the Public Domain Mark to CC BY-NC; `license` gives Wellcome's own wording and the
  licence URL, and `creditLine` the credit Wellcome asks for (`Source: Wellcome
  Collection`, with the reference number). Nothing is filtered out by licence.
- **Content advisories.** Some material (medical photography, human remains) is marked
  "Open with advisory"; the description says so first.
- **Most museum objects are elsewhere.** Henry Wellcome's object collection has been on
  long-term loan to the Science Museum since 1976, so `3-D Objects` here is a small set.
- Items that need a reader's login have no image URL, only the link to Wellcome's page.

### A note on NASA

The [NASA Image and Video Library](https://images.nasa.gov) isn't an art collection. It's
here for unexpected finds: craters on Mercury are named after artists, so searching
"Hokusai" finds one.

- **It has no rights field.** NASA says its material is
  [generally not subject to copyright in the United States](https://www.nasa.gov/nasa-brand-center/images-and-media/),
  but some items belong to others. `license` repeats any copyright notice found in the record.
  Finding none doesn't prove there is none, so read the description too.
- **NASA's logos are protected,** and pictures of people need care in commercial use.
- **Dates are NASA's own,** and can be a release date, not when a picture was taken. Items from
  Goddard's December 2017 bulk upload carry only the upload date, so they show no date.
- `records` searches include film and audio; `with_images` gives still images only.

### A note on the Finnish National Gallery

Ateneum, Kiasma, Sinebrychoff, the state art collection and the archives.

- **Images are CC0,** as the [API docs](https://kokoelma.kansallisgalleria.fi/api/swagger/) say.
  art-mcp still reads the licence on each image, and passes on what it finds.
- **Search first.** The API can't fetch one object by its id, so art-mcp keeps the records
  from recent searches. After a restart, search for the work again.
- **It is slow on purpose.** The [robots.txt](https://kokoelma.kansallisgalleria.fi/robots.txt)
  asks for five seconds between requests, and art-mcp waits that long, images included.

### A note on Rijksmuseum

This uses [Rijksmuseum Data Services](https://data.rijksmuseum.nl/docs/), which needs no
key — the older `www.rijksmuseum.nl/api` endpoint was retired and now answers `410 Gone`.

The new API serves [Linked Art](https://linked.art/) and has **no free-text search
parameter**, so `search_artworks` fans the keyword across `title`, `creator`, and
`description` and interleaves the hits. Search also returns bare identifiers, so each
result costs a follow-up lookup (plus two more to resolve its image) — expect Rijksmuseum
to be the slowest source in an all-museum search.

## Tools

- **`list_sources`** — which museums are queryable right now.
- **`search_artworks`** `{ query, source?, limit?, mode? }` — search one source or all of them; returns compact results with a `source` + `id` for each. There are two modes:
  - `records` (default): find records of works of art, with or without images.
  - `with_images`: only works that have an image.
- **`get_artwork`** `{ source, id }` — full metadata for one artwork, including the artist's biography for some Cleveland works.
- **`get_artist`** `{ name | wikidataId | ulanId }` — one artist from Wikidata and Getty's [Union List of Artist Names](https://www.getty.edu/research/tools/vocabularies/ulan/) (ULAN): biography, dates, teachers, students, family and patrons. Where the two differ, both are shown. If several people match, it returns a short list to choose from. ULAN relationships are passed on as recorded and can be wrong.
- **`get_artwork_image`** `{ source, id }` — downloads the image and returns it so the model can actually see it, with a citation, credit line and rights.
- **`format_citation`** `{ source, id, style? }` — a citation to copy and paste: `tasl` (artist, date, title, source, licence), `credit` (the museum's credit line), `markdown` (a house mix of APA and Harvard), `bibtex` or `csl-json`. It never guesses rights or which part of a name is the surname.

## Connect to Claude

This fork isn't on npm: the `art-mcp` package there is the original project. Build it from
source first (you need Node 18 or later):

```bash
git clone https://github.com/mildlydiverting/art-mcp.git
cd art-mcp
npm install
npm run build
```

### Claude Code

From the `art-mcp` folder:

```bash
claude mcp add art-mcp -- node "$PWD/dist/index.js"
```

### Claude Desktop: one-click bundle

Build the bundle from the `art-mcp` folder:

```bash
npm run build:mcpb
```

This runs the tests, then writes `art-mcp.mcpb` to the project folder. Double-click it to
install it in Claude Desktop. It asks for the optional API keys during setup, and you can
change them later in Settings > Extensions.

### Claude Desktop: config file

Add to `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "art-mcp": {
      "command": "node",
      "args": ["/absolute/path/to/art-mcp/dist/index.js"]
    }
  }
}
```

Restart the client, then try: *"Search the Met for Van Gogh and show me an image."*

### Adding API keys

All optional — sixteen sources work without any key. The server reads keys from the process
environment, so pass them through your MCP client's `env` block; a bare `.env` file is
**not** loaded automatically.

```json
{
  "mcpServers": {
    "art-mcp": {
      "command": "node",
      "args": ["/absolute/path/to/art-mcp/dist/index.js"],
      "env": {
        "HARVARD_API_KEY": "your-key-here",
        "SMITHSONIAN_API_KEY": "your-key-here",
        "TEPAPA_API_KEY": "your-key-here",
        "EUROPEANA_API_KEY": "your-key-here",
        "PARISMUSEES_API_KEY": "your-key-here",
        "MUSEUMDATASERVICE_API_KEY": "your-key-here",
        "FNG_API_KEY": "your-key-here"
      }
    }
  }
}
```

`SMITHSONIAN_API_KEY` is the one most worth setting: it is instant and self-service from
[api.data.gov](https://api.data.gov/signup/), and it is what unlocks the African, Asian
and Indigenous American collections.

## Rights and terms

Every source has its own rules about reuse. [RIGHTS.md](RIGHTS.md) lists each one: what its
terms say, a link to the official page, what art-mcp reads from the record, and when it was
last checked.

## Going easy on museum servers

art-mcp only sends requests when you ask for something. Every request names art-mcp and
links to this repository, and passes through a queue for that museum
([`src/lib/throttle.ts`](src/lib/throttle.ts)):

- at most three requests at once, and five a second, unless the museum's own guidance or
  the way its API works calls for something different
- if a museum says "too many requests", art-mcp stops for as long as it asks. It tries once
  more if that is ten seconds or less; otherwise it tells you when to try again

Daily and hourly quotas are not counted. When you use one up, the museum's own refusal
stops art-mcp.

## Privacy

art-mcp collects nothing itself: no accounts, no analytics, no telemetry. It runs on your
own computer and sends requests straight to each museum's API. A request carries your
search words or the record you asked for, your IP address, and a `User-Agent` header
naming art-mcp and its version. An API key goes only to the museum it belongs to.

Each museum handles those requests under its own privacy policy, listed below by `source`
id. Most of these policies cover the museum's website as a whole; few mention their API
separately.

### `met`

The Metropolitan Museum of Art: [Privacy Policy](https://www.metmuseum.org/en/policies/privacy-policy)

### `artic`

Art Institute of Chicago: [Terms](https://www.artic.edu/terms), which include the museum's privacy policy.

### `cleveland`

Cleveland Museum of Art: [Privacy Policy](https://www.clevelandart.org/privacy-policy)

### `rijksmuseum`

Rijksmuseum: [Privacy Policy](https://www.rijksmuseum.nl/en/privacy-policy)

### `nationalgallery`

National Gallery, London: [General Privacy Notice](https://www.nationalgallery.org.uk/general-privacy-notice)

### `whitney`

Whitney Museum of American Art: [Privacy Policy](https://whitney.org/privacy-policy)

### `smk`

SMK, National Gallery of Denmark: [smk.dk](https://www.smk.dk/). The privacy and cookie
policy, in Danish, is linked as "Privatliv og cookies" in the site footer.

### `risd`

RISD Museum: [RISD Privacy Policy](https://policies.risd.edu/operations/risd-privacy-policy/),
which covers RISD's websites unless a unit's own site says otherwise.

### `getty`

J. Paul Getty Museum: [Privacy Policy](https://www.getty.edu/legal/privacy/). `get_artist` also
asks Getty for artist records, and Wikidata for artist facts.

### `vam`

Victoria and Albert Museum: [Privacy notice](https://www.vam.ac.uk/privacypolicy)

### `japansearch`

Japan Search, run by the National Diet Library: [Privacy Policy](https://jpsearch.go.jp/en/policy/privacy)

### `puam`

Princeton University Art Museum: no privacy policy of its own was found for the museum's website
or API, so [Princeton University's Privacy Notice](https://www.princeton.edu/privacy-notice)
is the closest, and it applies to University websites "unless a different notice is provided".

### `wellcome`

Wellcome Collection: [Wellcome privacy statement](https://wellcome.org/about-us/our-people/governance/privacy-and-terms/privacy-statement)

### `wellcome-library`

Same as `wellcome`.

### `nasa`

NASA: [Web Privacy Policy and Important Notices](https://www.nasa.gov/privacy/)

### `wikidata`

Wikidata and Wikimedia Commons: [Wikimedia Foundation Privacy Policy](https://foundation.wikimedia.org/wiki/Policy:Privacy_policy)

### `fng`

Finnish National Gallery: [Privacy Policies](https://kokoelma.kansallisgalleria.fi/en/tietosuoja)

### `harvard`

Harvard Art Museums: [Privacy Statement](https://harvardartmuseums.org/privacy-statement)

### `smithsonian`

Smithsonian Institution: [Privacy Statement](https://www.si.edu/privacy). Requests go
through api.data.gov, the US General Services Administration's API gateway, which issues
the key.

### `tepapa`

Museum of New Zealand Te Papa Tongarewa: [Privacy](https://www.tepapa.govt.nz/privacy)

### `europeana`

Europeana: [Privacy statement](https://www.europeana.eu/rights/privacy-policy)

### `europeana-archives`

Same as `europeana`.

### `parismusees`

Paris Musées: the collections site publishes only
[legal notices](https://www.parismuseescollections.paris.fr/node/271810) and
[terms of use](https://www.parismuseescollections.paris.fr/conditions-generales-d-utilisation).
The Paris Musées public institution's privacy policy is published on its member museums'
sites, for example the [Palais Galliera's](https://www.palaisgalliera.paris.fr/en/privacy-policy).

### `mds`

Museum Data Service: [Privacy notice](https://museumdata.uk/privacy/)

## Reliability

Museum APIs rot quietly. The Rijksmuseum endpoint this server was originally built on was
retired and started answering `410 Gone` with no announcement — the kind of break that
only surfaces when a user hits it.

So a [weekly check](.github/workflows/smoke.yml) tries search, details and an image on every
live source. If one fails, it is tried again a few hours later. If it fails twice, it goes on
a single GitHub issue, which closes when every museum on it works again. The "museum alerts"
badge above is 1 while that issue is open. Run the check yourself with:

```bash
npm run smoke            # every source
npm run smoke -- getty   # just one
```

The [offline tests](.github/workflows/test.yml) run on every push, and never contact a museum.

## Development

```bash
npm install
npm run build     # compile to dist/
npm run dev       # run from source with tsx
npm run inspect   # build + open the MCP Inspector
npm test          # offline tests
npm run smoke     # exercise every provider against the live APIs
```

## License

MIT
