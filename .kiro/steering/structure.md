# Project structure

```
data/                    Project data only. No code. substances.csv is the source of truth;
                         the original notes live in data/pharmacological-basics/
src/                     The entire website (Vite root). Nothing site-related lives outside it.
  index.html
  main.ts
  data/                  CSV loaders, validation, join and index builders (code, not data)
  ui/                    table, detail view, compare view, charts, filters
  styles/                tokens.css (light and dark variables), base.css
package.json, vite.config.ts, tsconfig.json   at repo root (tooling only)
infra/                   AWS CDK app (TypeScript, own package.json) for hosting. See .kiro/specs/deploy.
.github/                 workflows (ci, deploy, infra-check) and dependabot config
.kiro/
  steering/              product, tech, structure
  specs/<feature>/       requirements.md, design.md, tasks.md
```

Conventions: snake_case for data fields (matches the data model), camelCase for TypeScript identifiers. Ids are stable lowercase slugs (e.g. `psilocybin`).
