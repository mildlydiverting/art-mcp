---
created: 2026-12-26T18:53:38+00:00
timestamp: 2026-12-26T18:53:38+00:00
---
# Rights and terms, by source

Where each source states its terms, what they say, and what art-mcp reads. This is a guide,
not legal advice: follow the link, and check the record, before you reuse anything.

`get_artist` is not a museum source, so it has no row below. It reads Wikidata (CC0) and Getty's
Union List of Artist Names, which Getty's [developer docs](https://data.getty.edu/vocabularies/docs/)
give as CC0 (checked 2026-12-28). Credit is asked as a courtesy. Some older Getty pages still
name the earlier ODC-By licence.

art-mcp doesn't hide works because of their licence. It passes on the museum's own rights
wording and credit line, where the museum gives them.

**Checked** is the date the official wording was last looked at. **†** marks a detail taken
from this project's own notes or code that still needs confirming on the official page.

| Source | Records | Images | Official terms | What art-mcp reads | Checked |
| --- | --- | --- | --- | --- | --- |
| `met` | CC0 | CC0 where marked Open Access; others limited to non-commercial, educational and personal use | [Image and data resources](https://www.metmuseum.org/policies/image-resources), [FAQ](https://www.metmuseum.org/policies/frequently-asked-questions-image-and-data-resources), [terms](https://www.metmuseum.org/policies/terms-and-conditions) | `isPublicDomain`, `rightsAndReproduction` | 2026-12-26 |
| `artic` | CC0; descriptions may differ † | CC0 where marked public domain; others through Art Resource | [Image licensing](https://www.artic.edu/image-licensing), [open access](https://www.artic.edu/open-access/open-access-images), [terms](https://www.artic.edu/terms) | `is_public_domain`, `copyright_notice` | 2026-12-26 |
| `cleveland` | CC0 for open access content | CC0 for open access content | [Open access](https://www.clevelandart.org/open-access), [terms](https://clevelandart.org/terms-and-conditions) | `share_license_status`, `copyright` | 2026-12-26 |
| `rijksmuseum` | CC0 | CC0 for works free of copyright; stated in each record | [Data policy](https://www.rijksmuseum.nl/en/data/policy), [information and data policy](https://data.rijksmuseum.nl/policy/information-and-data-policy) | Rights statement on each image | 2026-12-27 |
| `nationalgallery` | CC0; descriptions CC BY 4.0 † | CC BY-NC-ND 4.0 † | [Collection data](https://www.nationalgallery.org.uk/documentation/ngacuk/collection-data), [licences](https://www.nationalgallery.org.uk/documentation/ngacuk/licences) | Fixed statement; images only where the Gallery flags them public | 2026-12-26 |
| `whitney` | Downloadable datasets CC0; API data "may be protected by copyright" | Not openly licensed; personal use, otherwise licensed through Scala | [Open access](https://whitney.org/open-access), [API](https://whitney.org/about/website/api), [images and permissions](https://whitney.org/collection/images-and-permissions), [terms](https://whitney.org/terms-and-conditions) | Copyright notice on each work, plus a fixed statement | 2026-12-26 |
| `smk` | Not found | Public domain works are free to use; others in copyright | [SMK Open](https://smk.dk/en/article/smk-open), [API](https://smk.dk/en/article/smk-api) | `public_domain`, `rights` | 2026-12-26 |
| `risd` | Not found | Unrestricted for public domain works; otherwise contact the museum. art-mcp shows no RISD images | [API](https://risdmuseum.org/node/1151906), [image request](https://risdmuseum.org/node/13783) | `publicDomain` | 2026-12-26 |
| `getty` | CC0; some descriptions and biographies CC BY 4.0 or other terms, stated in the record | CC0 for Open Content works; others personal and non-commercial | [Collection data](https://data.getty.edu/museum/collection/docs/), [terms of use](https://www.getty.edu/legal/terms-of-use/), [Open Content FAQs](https://www.getty.edu/projects/open-content-program/faqs/) | Rights statement in each record | 2026-12-27 |
| `vam` | Under the V&A's API terms | Non-commercial, with size limits: up to A5 in print and 768 pixels online | [Terms and conditions](https://www.vam.ac.uk/info/va-websites-terms-conditions/) (section 9 covers the API) | Fixed statement; no per-object field | 2026-12-26 |
| `japansearch` | CC0 unless the contributing database says otherwise | Set by each contributing organisation | [Policy](https://jpsearch.go.jp/en/policy), [rights statements](https://jpsearch.go.jp/en/policy/available-rights-statements) | `contentsRightsType` | 2026-12-26 |
| `puam` | Not stated in the API | Public domain works can be downloaded freely; others need permission | [Image use and access](https://artmuseum.princeton.edu/collections/image-use-and-access), [terms](https://artmuseum.princeton.edu/terms-and-conditions) | Restriction flags; fixed statement | 2026-12-01 |
| `wellcome` | CC0 † | Varies: public domain, Creative Commons or in copyright | [Copyright and images](https://docs.wellcomecollection.org/collections-information/lQ0fMyP8xr8hWWJiQkfl/enquiries/images-and-copyright/copyright-images), [terms](https://wellcome.org/about-us/privacy-and-terms) | `license` on the digital item | 2026-12-26 |
| `wellcome-library` | Same as `wellcome` | Same as `wellcome` | [Copyright: archives](https://docs.wellcomecollection.org/collections-information/lQ0fMyP8xr8hWWJiQkfl/enquiries/images-and-copyright) | `license` on the digital item | 2026-12-26 |
| `nasa` | Not stated separately | Generally not subject to copyright in the United States; some items belong to third parties. Logos and insignia are protected | [Images and media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) | No rights field: any copyright notice in the credits or description; otherwise a fixed statement | 2026-12-28 |
| `wikidata` | CC0 | Set file by file on Wikimedia Commons | [Wikidata licensing](https://www.wikidata.org/wiki/Wikidata:Licensing), [reusing Commons content](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) | Copyright status of the work (P6216), not the Commons file's licence | 2026-12-26 |
| `harvard` | Not found | Personal, non-commercial use, with credit | [Licensing](https://harvardartmuseums.org/licensing), [API](https://github.com/harvardartmuseums/api-docs) | `copyright`; fixed statement | 2026-12-26 |
| `smithsonian` | CC0 where marked; otherwise "usage conditions apply" | CC0 where marked; others personal, educational and non-commercial | [Terms of use](https://www.si.edu/termsofuse), [Open Access](https://si.edu/openaccess), [Open Access FAQ](https://www.si.edu/openaccess/faq) | Usage access field on the media | 2026-12-26 |
| `tepapa` | CC BY 4.0 | Varies by image; many are All Rights Reserved. Te Papa asks for respectful use of images of taonga and tūpuna | [API terms of use](https://tepapa.govt.nz/api-terms-of-use), [copyright](https://www.tepapa.govt.nz/copyright-and-terms-use) notes:[[Te Papa Collections API]] | `rights.title` | 2026-12-26 |
| `europeana` | CC0 | Rights statement on each item | [Terms of use](https://europeana.eu/en/rights/terms-of-use), [data sources](https://www.europeana.eu/rights/europeana-data-sources) | `edm:rights` | 2026-12-26 |
| `europeana-archives` | Same as `europeana` | Same as `europeana` | [Terms of use](https://europeana.eu/en/rights/terms-of-use) | `edm:rights` | 2026-12-26 |
| `parismusees` | Reuse allowed for information, teaching and professional purposes; cite Paris Musées and link to its site | CC0 where marked; others all rights reserved | [Terms of use, in French](https://www.parismuseescollections.paris.fr/conditions-generales-d-utilisation) | `fieldImageLibre`, `fieldImageDroits` | 2026-12-26 |
| `mds` | Set by each museum, on each record. Credit the museum and Museum Data Service | Not covered by the record's licence; check with the museum | [Search API terms and fair use](https://museumdata.uk/using-data/search-api-terms-and-fair-use-guidance/) | `data_use_licence`, `licence_url` | 2026-12-26 |
| `fng` | Not stated | CC0, per the API docs and each image\'s licence field | [API docs](https://kokoelma.kansallisgalleria.fi/api/swagger/), [robots.txt](https://kokoelma.kansallisgalleria.fi/robots.txt) (crawl delay of 5 seconds). No separate API terms were found | `multimedia[].license` | 2027-01-01 |

## Credit wording

What each museum asks for when its images or data are used, and what art-mcp adds to the
`credit` citation. Where the museum gives no wording, art-mcp uses its own credit line and
object number and adds nothing. Looked up on 2026-12-27 through a page-summary tool, some
from copies saved on 26 December, so the wording is as that tool reported it. **†** marks
wording that was paraphrased, or read from a page that did not load in full. Check the page
before relying on any of it.

| Source | Asks for | Page | art-mcp adds |
| --- | --- | --- | --- |
| **`met`** | Encouraged, not required: "The Metropolitan Museum of Art, New York", then the work's credit line | [FAQ](https://www.metmuseum.org/policies/frequently-asked-questions-image-and-data-resources) | Nothing extra: the credit already follows this order, with the object number |
| **`artic`** | Requested for CC0 images: a caption, "Artist. Title, Date. The Art Institute of Chicago." | [Image licensing](https://www.artic.edu/image-licensing) | That caption, when the work has an image |
| **`cleveland`** | Not found †. Its FAQ asks "Do open access artworks require citations?" but the answer did not load | [Open access](https://www.clevelandart.org/open-access) | Nothing |
| **`rijksmuseum`** | No wording. A credit line and data citation are "good practice", not required | [Information and data policy](https://data.rijksmuseum.nl/policy/information-and-data-policy) (section 3.8) | Nothing |
| **`nationalgallery`** | No wording. Asks, but does not require, that you write to say what you are doing | [Licences](https://www.nationalgallery.org.uk/documentation/ngacuk/licences) | Nothing |
| **`whitney`** | No wording found. Works marked "ARS" need clearance through Artists Rights Society | [Images and permissions](https://whitney.org/collection/images-and-permissions) | Nothing |
| **`smk`** | No wording found | [SMK Open](https://smk.dk/en/article/smk-open) | Nothing |
| **`risd`** | Encouraged: "Courtesy of the RISD Museum, Providence, RI." | [Image request](https://risdmuseum.org/node/13783) | Nothing: art-mcp shows no RISD images |
| **`getty`** | "Digital image courtesy of Getty's Open Content Program." | [Open Content FAQs](https://www.getty.edu/projects/open-content-program/faqs/) | That line, for Open Content images |
| **`vam`** | Required for images: "© Victoria and Albert Museum, London". No wording for API data | [Terms and conditions](https://www.vam.ac.uk/info/va-websites-terms-conditions/) (sections 3 and 5) | That line, when the record has an image |
| **`japansearch`** | Encouraged, as goodwill: name the database and its provider, say the data came from Japan Search, and link | [Policy](https://jpsearch.go.jp/en/policy) | "Database: …" where the record names one, and "Retrieved from Japan Search" |
| **`puam`** | Requested: "Image courtesy of the Princeton University Art Museum." | [Image use and access](https://artmuseum.princeton.edu/collections/image-use-and-access) | That line, when an image is shown |
| **`wellcome`**, **`wellcome-library`** | A source credit of "Wellcome Collection". Other credits depend on the item's licence, which the item states | [Copyright and images](https://docs.wellcomecollection.org/collections-information/lQ0fMyP8xr8hWWJiQkfl/enquiries/images-and-copyright/copyright-images) | "Source: Wellcome Collection" and the reference number (already there) |
| **`nasa`** | "NASA should be acknowledged as the source of the material." No format given. Looked up 2026-12-28 | [Images and media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) | "NASA", unless the record's own credit already names it |
| **`wikidata`** | Not yet checked: the Commons reuse page would not load | [Reusing Commons content](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) | Nothing |
| **`harvard`** | Personal, non-commercial use: "Harvard Art Museums" and the image URL, as a courtesy. Licensed use: the wording in the permission | [Licensing](https://harvardartmuseums.org/licensing) | Nothing |
| **`smithsonian`** | CC0: none required; a short caption (title, author, source, licence, link) is suggested. Other content: cite author and source, link to the site, keep any notices | [Open Access FAQ](https://www.si.edu/openaccess/faq), [Terms of use](https://www.si.edu/termsofuse) | Nothing |
| **`tepapa`** | Images: show the item's caption and link to its page, as best practice. Data: credit optional. Website content: cite the site and date † | [API terms of use](https://tepapa.govt.nz/api-terms-of-use), [copyright](https://www.tepapa.govt.nz/copyright-and-terms-use) | The item's `caption`, when an image is shown. Its contents are not documented and not yet checked on a live record |
| **`europeana`**, **`europeana-archives`** | Metadata: attribute the data providers "whenever possible". Items: follow the rights shown with each | [Terms of use](https://europeana.eu/en/rights/terms-of-use) | "<provider>, via Europeana" (already there) |
| **`parismusees`** | Name the work, its author, "Paris Musées" and the museum, and link to Paris Musées. Opening words of the CC0 clause are cut off on the page † | [Terms of use](https://www.parismuseescollections.paris.fr/conditions-generales-d-utilisation) (section 1.3.1) | "Source: Paris Musées" and its link, when a free image is shown |
| **`mds`** | Credit the museum and Museum Data Service. Its example: "Data courtesy of [Museum] via museumdata.uk. Licensed under [licence]" | [Search API terms](https://museumdata.uk/using-data/search-api-terms-and-fair-use-guidance/) | That wording, with "Record data licensed under", since the licence does not cover the image |
| **`fng`** | Nothing asked: CC0. Its object pages credit \"Photo: Finnish National Gallery / <photographer>\" | [Example object page](https://kokoelma.kansallisgalleria.fi/en/object/580610) | \"Finnish National Gallery / <museum>\", and that photo line when the record names a photographer |

## Known gaps

- `wikidata` reports the artwork's copyright status, not the licence of the photograph.
- `mds` and `puam` give no rights for individual images, so their citations say "Rights not stated".
- `nasa` has no rights field. art-mcp repeats a copyright notice when it finds one, but can miss one worded differently.
- `cleveland` and `wikidata` still need their credit wording checked on the page, and `tepapa`'s caption needs checking on a live record (see **†** above).

## Keeping this up to date

This file is the master copy. When adding a source, add a row here: `npm test` fails if one
is missing. When a source's terms change, update the row and its date in the same commit, so
the file's history shows what was known and when.
