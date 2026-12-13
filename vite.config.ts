import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { validateDataPlugin } from './tools/validate-data.ts';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The website lives in ./src. Project data lives in ./data and is imported at build time.
export default defineConfig({
  root: 'src',
  base: './',
  plugins: [validateDataPlugin(r('./data'))],
  resolve: { alias: { '@data': r('./data') } },
  server: { fs: { allow: [r('.')] } },
  build: { outDir: '../dist', emptyOutDir: true },
});
