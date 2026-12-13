# Tech stack

- Static site, no backend. Build tool: Vite. Language: TypeScript, vanilla (no UI framework).
- Tables: Tabulator (MIT). Chosen for built-in responsive column collapse, header filters, sorting, virtual DOM for large lists, and plain-CSS theming that can follow CSS variables. See `design.md` in the drug-reference-app spec for the comparison.
- Charts: Chart.js, only where a feature needs a graph. Chart colors read from the same CSS variables as the rest of the UI so they follow dark mode.
- Site code: everything under `./src` (Vite `root: 'src'`). Data stays in `./data` and is imported at build time through the `@data` alias.
- Data: CSV files in `./data`, one file per table, parsed with PapaParse and validated at build time. `data/substances.csv` exists today. Other tables are derived from it or added later.
- Theming: CSS custom properties plus `@media (prefers-color-scheme: dark)`. Do not add a toggle or persist a theme choice.
- Accessibility: WCAG 2.1 AA contrast in both themes. Never rely on color alone for severity or status (use text or icon too).
- Tests: Vitest for logic (search, joins, validation). Playwright for responsive and theme smoke tests.
