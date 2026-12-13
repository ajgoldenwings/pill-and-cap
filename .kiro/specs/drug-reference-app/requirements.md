# Requirements: Drug Reference App

## Introduction
A responsive, static website where medical professionals browse and search a reference list of substances, filter by country, view details, and compare interactions. All content comes from JSON files in `./data`.

## Glossary
- **Substance**: one active compound (one row in `substances`).
- **Reference table**: the main list view of substances.
- **Detail view**: the page or panel for one substance.

## Requirements

### R1. Data model
**User story:** As a maintainer, I want a defined relational data model in `./data`, so that content can be added and audited without code changes.

Acceptance criteria
1. The system shall load one CSV file per table from `./data` (`substances.csv` first; the rest are added as the data grows): `substances`, `aliases`, `categories`, `substance_categories`, `medical_uses`, `substance_medical_uses`, `legal_status`, `effects`, `substance_effects`, `interactions`, `sources`.
2. The `substances` table shall have `id`, `common_name`, `scientific_name`, `origin_type` (`synthetic | plant | fungal | semi_synthetic`), `is_psychoactive`, and `summary`. It also carries `brand_names`, `drug_class`, `medical_uses`, `key_warnings`, and `source_section` (semicolon-separated lists) until those move to their own tables. `scientific_name`, `origin_type`, and `is_psychoactive` may be blank when the source notes do not state them. The UI shows blanks as "Not recorded".
3. The `aliases` table shall map each alias (everyday name, brand name, or slang) to exactly one `substance_id`, with an `alias_type` of `common | brand | slang`.
4. The `substance_medical_uses` table shall have an `evidence_status` of `approved | clinical_trial | traditional | none`.
5. The `legal_status` table shall have `substance_id`, `country_code`, optional `region_code`, `schedule_label`, and `status` (`otc | prescription | controlled | restricted | illegal`).
6. The `effects` table shall have an `effect_type` of `desired | neutral | side_effect | risk`. The `substance_effects` table shall have an optional `likelihood` of `rare | uncommon | common | very_common`.
7. The `interactions` table shall store each pair once, with `substance_a_id` sorted before `substance_b_id`, a `severity` of `minor | moderate | major`, and plain-language `notes`.
8. Each fact row in `substance_medical_uses`, `legal_status`, `substance_effects`, and `interactions` shall carry a `source_id` referencing `sources`.
9. The `sources` table shall have `id`, `title`, `publisher`, `url`, and `last_reviewed_at`.

### R2. Data validation
**User story:** As a maintainer, I want bad data to fail the build, so that broken references never reach clinicians.

Acceptance criteria
1. When the build runs, the system shall validate every file against its schema.
2. If a foreign key points to a missing row, then the build shall fail and name the file, row, and field.
3. If an enum value is not allowed, an interaction pair is duplicated or unsorted, or an id is duplicated, then the build shall fail with the same level of detail.
4. If an alias, case-insensitively, maps to two substances, then the build shall fail.

### R3. Reference table
**User story:** As a clinician, I want a sortable, filterable list of substances, so that I can scan quickly.

Acceptance criteria
1. The reference table shall show these columns: Name (`common_name`), Origin (`origin_type`), Effect Class (category badges), Medical Role (best `evidence_status` across the substance's uses), Legal Status (for the selected country).
2. The table shall sort by any column and filter by Origin, Effect Class, Medical Role, and Legal Status.
3. Medical Role priority for display shall be `approved` > `clinical_trial` > `traditional` > `none`.
4. When the viewport is narrow, the table shall keep Name visible and move other columns into an expandable row, with no horizontal page scroll.
5. The table shall show 1,000 rows without perceptible lag on a mid-range phone.
6. Status and role badges shall include text, not color alone.

### R4. Search
**User story:** As a clinician, I want to search by any name I know, so that I find the substance even when I use slang or a brand name.

Acceptance criteria
1. The search box shall match `common_name`, `scientific_name`, and every alias, case-insensitively and ignoring diacritics.
2. When a search matches via an alias, the row shall show the matched alias (for example, "shrooms" returns Psilocybin with "matched: shrooms").
3. Search results shall update as the user types, with no page reload.
4. If nothing matches, the system shall show an empty state that suggests clearing filters.

### R5. Country-aware legal status
**User story:** As a clinician, I want legal status for my country, so that the table reflects local rules.

Acceptance criteria
1. The system shall provide a country selector listing countries present in `legal_status`.
2. When a country is selected, the Legal Status column shall show the status for that country, and shall prefer a matching `region_code` row when a region is also selected.
3. If no row exists for the selected country, then the column shall show "No data" and not a guess.
4. The initial country shall come from the browser locale when it matches available data. Otherwise no country is selected and the column shows a status summary across countries.
5. The selected country shall be kept in the URL query string so views can be shared.

### R6. Detail view
**User story:** As a clinician, I want one page per substance, so that I can see everything in one place.

Acceptance criteria
1. The detail view shall show summary, names and aliases, categories, medical uses with evidence status, legal status by country, effects grouped by `effect_type`, and interactions.
2. Every medical use, legal entry, effect, and interaction shall show its source with a link and `last_reviewed_at`.
3. Each substance shall have a stable URL by `id`.

### R7. Charts
**User story:** As a clinician, I want charts where a graph is clearer than a list.

Acceptance criteria
1. The system shall render graphs with Chart.js.
2. The detail view shall include a horizontal bar chart of effect likelihood, grouped by `effect_type`.
3. The overview shall include a chart of substance counts by category.
4. Each chart shall have an accessible text alternative (a data table or `aria-label` summary).
5. Chart colors, text, and grid lines shall follow the active theme.

### R8. Interaction compare
**User story:** As a clinician, I want to compare substances, so that I can check combinations.

Acceptance criteria
1. The user shall be able to select two or more substances and see a matrix of pairwise interactions.
2. Each matrix cell shall show severity as text plus color, and open the interaction notes and source.
3. If a pair has no recorded interaction, the cell shall read "No data recorded" and not "Safe".

### R9. Responsive layout
**User story:** As a user on any device, I want the site to fit my screen.

Acceptance criteria
1. The layout shall work from 320 px to 2560 px wide with no horizontal page scroll.
2. Touch targets shall be at least 44 by 44 px.
3. The layout shall work with touch, mouse, and keyboard.

### R10. Automatic dark mode
**User story:** As a user, I want the site to match my device theme without extra setup.

Acceptance criteria
1. The system shall use dark colors when the OS reports `prefers-color-scheme: dark`, and light colors otherwise.
2. When the OS theme changes while the page is open, the page, table, and charts shall update without reload.
3. The system shall not provide a theme toggle or store a theme preference.
4. Text and badges shall meet WCAG 2.1 AA contrast in both themes.

### R11. Trust and safety messaging
Acceptance criteria
1. Every page shall show a visible notice that content is informational and not a substitute for clinical judgment.
2. The system shall not show any medical or legal claim without a linked source.
3. The footer shall show the date of the most recent `last_reviewed_at` in the data.

### R12. Revision 2 (listing, defaults, seeded interactions, layout)
**User story:** As a clinician, I want medical uses and effects visible, a US-only legal view, seeded interactions, and a full-width layout.

Acceptance criteria
1. The detail view shall list every medical use and effect for a substance, including those from `substances.csv` that have no linked source. An item with no linked source shall be labeled "No linked source yet (course notes)" and shall not be styled as verified fact. This refines R11.2 for display of course-note items only.
2. When a medical use or effect has one linked source, it shall show a link. When it has more than one, it shall show a dropdown (disclosure) listing each source with its link and `last_reviewed_at`.
3. Effects shall be built from the `effects` and `substance_effects` tables when present, and shall be seeded in `data/` for every substance so the effects section is not empty.
4. The country selector, region selector, and Legal Status column shall be hidden in the UI. The country shall default to `US`. Legal data and URL parsing remain in the code so the UI can be re-enabled later.
5. `data/` shall contain `sources.csv` and `interactions.csv` seeded with commonly documented drug-drug interactions between substances in `substances.csv`. Each interaction row shall have a `source_id` pointing to a source row whose `last_reviewed_at` is the "as of" date and whose title states the content is a curated summary needing clinician verification. Interaction pairs shall be sorted and unique (R2).
6. The main content area shall have no left or right margin and shall have 16px padding on all sides.
7. Medical uses shall be shown as one comma-separated inline list. An item with no linked source shall not show a visible "No linked source yet" label. The text shall be available on hover and when the item is pressed or focused (keyboard and touch), and not by color alone. Items with sources keep the link or dropdown (R12.2).

### R13. Table header and filters
**User story:** As a clinician, I want a clean table header with compact filters.

Acceptance criteria
1. Each filterable column header shall show a filter icon button (with an accessible name) instead of an always-visible dropdown. Pressing it opens a small menu or popover with the options. The icon shall show an active state (not color alone, e.g. a dot or count) when that column is filtered.
2. The Name column header shall show a search icon button (with an accessible name) instead of an always-visible input. Pressing it opens a popover containing the search box, which shall filter the Name column (names, scientific names, aliases per R4). The popover closes on Escape, Enter, or an outside click, and keeps the typed text. The icon shall show an active state (not color alone) while a search is applied.
3. Choosing the "all" or empty option in a column filter shall clear that filter and restore the rows.
4. A "Clear all filters" button shall reset every column filter and the search box. It shall be disabled or hidden when no filter is active.
5. Clicking the site title in the navbar shall navigate to the root (`#/`, list view) and clear no data other than leaving detail or compare views.
6. The "Compare interactions" link shall be a menu item in a navigation landmark (`nav`) in the navbar, next to the site title, and shall no longer appear in the list view body. It shall keep the country query, show `aria-current="page"` (with a visible style that is not color alone) on the compare view, and wrap without horizontal scroll at 320 px.
7. The header shall remain keyboard accessible, meet 44px touch targets, WCAG 2.1 AA in both themes, and not cause horizontal page scroll at 320 px.

### R14. Logo and favicon
**User story:** As a user, I want a recognizable mark for the site, so that the tab and the page feel like one product.
Acceptance criteria
1. The site shall have an SVG mark that combines a pill and a mushroom cap (the capsule forms the mushroom stem), stored at `src/public/favicon.svg` and used as the favicon.
2. The mark shall appear in the navbar next to the site title and link to the list view with the title. It shall be decorative (`alt=""`) because the title text names the link.
3. The mark shall use a dark outline so it stays legible on light and dark tab bars and on both themes, and shall not rely on color alone to be recognizable.
4. The mark shall be served from the site's own origin, so the Content-Security-Policy (`img-src 'self'`) allows it.
### R15. Seed medical uses and evidence status
**User story:** As a clinician, I want the Medical Role column filled in, so that I can see whether each use is approved or less established.
Acceptance criteria
1. `data/medical_uses.csv` shall hold one row per distinct use named in the `medical_uses` list of `substances.csv` (case-insensitive), and `data/substance_medical_uses.csv` shall hold one row per substance and use.
2. Each `substance_medical_uses` row shall carry an `evidence_status` and a `source_id`. The source shall be `curated-medical-uses`, whose title states that it requires clinician verification, in line with `curated-interactions` and `curated-effects`.
3. Uses that match a regulatory-approved indication for the substance shall be `approved`. Uses supported by trial evidence but not an approved indication for that substance (off-label) shall be `clinical_trial`. No use shall be marked `traditional` without a traditional-use source.
4. Every status that is not clearly `approved` shall be listed in `.kiro/specs/drug-reference-app/medical-role-review.md` for human confirmation.
5. After seeding, every substance shall show a Medical Role in the table, and the detail view shall show each use with its source instead of "No linked source yet".
## Open questions
- Which countries must be covered first?
- Should the site be deployed somewhere specific (GitHub Pages, S3/CloudFront, other)?
