# Design: Drug Reference App

## Overview
A static single-page app built with Vite and vanilla TypeScript. The site code lives in `./src`. At build time, CSV in `./data` is imported (`@data` alias) and bundled. At runtime the browser builds in-memory indexes and renders views. No server.

## Table library decision

| Option | Fit with Chart.js and this app | Trade-off |
|---|---|---|
| **Tabulator** (recommended) | Framework-agnostic, so it sits beside Chart.js with no adapter. Built-in responsive collapse, header filters, multi-sort, virtual rendering, custom cell formatters for badges. Theming through CSS, so it can use our CSS variables. MIT. | Default styling is generic and needs a custom theme. API is imperative. |
| TanStack Table | Headless, so full control of markup and accessibility. | We would build sorting UI, responsive layout, and rendering ourselves. More code for little gain at this scale. |
| AG Grid Community | Very capable. | Heavy bundle. Charting is an Enterprise feature, which overlaps with Chart.js. Dark theming is more work. |
| DataTables | Mature. | Requires jQuery. Weaker responsive and theming story. |
| Build our own | Smallest bundle. | Reimplements sort, filter, virtualization, and responsive collapse. Not worth it. |

Decision: Tabulator, themed with our own CSS variables. Revisit if the list stays under about 200 rows and Tabulator proves heavy, since a plain `<table>` would then be enough.

## Architecture
- `src/data/schema.ts`: Zod schemas per table, plus cross-table checks (foreign keys, unique aliases, sorted interaction pairs).
- `src/data/store.ts`: loads JSON, builds indexes: `substanceById`, `aliasIndex`, `categoriesBySubstance`, `bestEvidenceBySubstance`, `legalBySubstanceAndCountry`, `interactionByPair`.
- `src/data/search.ts`: normalizes text (lowercase, strip diacritics) and matches name, scientific name, and aliases. Returns the substance and the matched alias. An in-house prefix and substring scan is enough at this size. Fuse.js is the fallback if fuzzy matching is later required.
- `src/ui/table.ts`: Tabulator setup and badge formatters.
- `src/ui/detail.ts`, `src/ui/compare.ts`, `src/ui/charts.ts`, `src/ui/filters.ts`.
- Routing: hash router (`#/`, `#/s/<id>`, `#/compare?ids=a,b`). State such as `country` lives in the query string.

## Data files (`./data`)
`data/substances.csv` is the first data file. It was extracted from `data/pharmacological-basics/final-quiz-review.md` (31 substances, each with a `source_section` column). Fields not stated in the notes (`scientific_name`, `origin_type`, `is_psychoactive`) are blank and need review before they are filled in. Other tables follow the same CSV convention, file name equals table name. The JSON below shows row shape only.

```json
// substances.json
{ "id": "psilocybin", "common_name": "Psilocybin", "scientific_name": "4-phosphoryloxy-N,N-dimethyltryptamine",
  "origin_type": "fungal", "is_psychoactive": true, "summary": "..." }
// aliases.json
{ "id": "al_001", "substance_id": "psilocybin", "alias": "shrooms", "alias_type": "slang" }
// legal_status.json
{ "id": "ls_001", "substance_id": "psilocybin", "country_code": "US", "region_code": null,
  "schedule_label": "Schedule I", "status": "illegal", "source_id": "src_001" }
// interactions.json  (a < b alphabetically)
{ "id": "ix_001", "substance_a_id": "ibuprofen", "substance_b_id": "sertraline",
  "severity": "moderate", "notes": "...", "source_id": "src_002" }
```

Join tables (`substance_categories`, `substance_medical_uses`, `substance_effects`) carry `substance_id` plus the related id, and the fact tables carry `source_id`.

Ambiguity to resolve: `interactions` and the other fact rows get a `source_id` here. This is an addition to your model and is needed for R1.8 and R11.2.

## Table column derivation
| Column | Derivation |
|---|---|
| Name | `substances.common_name` |
| Origin | `substances.origin_type` |
| Effect Class | names from `substance_categories` joined to `categories` |
| Medical Role | highest-priority `evidence_status` from `substance_medical_uses` |
| Legal Status | `legal_status.status` for selected country (and region), else "No data" |

Search matches against name, scientific name, and aliases. The match source is stored on the row for display.

## Theming
`tokens.css` defines variables (`--bg`, `--surface`, `--text`, `--muted`, `--border`, `--accent`, severity and status colors) for light, then overrides inside `@media (prefers-color-scheme: dark)`. Add `color-scheme: light dark` on `:root`.

Charts: `charts.ts` reads computed CSS variables when creating a chart. A `matchMedia('(prefers-color-scheme: dark)')` change listener rebuilds the charts' colors (set `chart.options`, call `chart.update()`). Tabulator needs no JS because it is styled through the same variables.

## UX notes
- Sticky search bar and filters at the top. Country selector next to search.
- Dense rows on desktop; larger touch rows on phones.
- Neutral clinical palette, with severity and legal status shown as text badges with icons.
- Keyboard: `/` focuses search, arrow keys navigate rows, Enter opens detail.
- Persistent footer notice (R11).

## Charts
- Effect likelihood: horizontal bar, one dataset per `effect_type`, likelihood mapped to 1 to 4. Missing likelihood is shown as "unspecified" in the text alternative and omitted from the bar.
- Category counts: bar or doughnut on the overview.
- Every chart is paired with a visually hidden data table.

## Testing
- Vitest: schema failures for each rule in R2, search (alias, diacritics), Medical Role priority, legal lookup fallback.
- Playwright: 320, 768, and 1280 px widths with no horizontal scroll; emulate `colorScheme: 'dark'` and toggle at runtime to verify the table and charts update; no element named like a theme toggle exists.

## Risks
- Medical and legal data go stale. Mitigation: `last_reviewed_at` in the UI and a build warning for sources older than 12 months.
- Legal rows are incomplete by country. Mitigation: explicit "No data" state.
