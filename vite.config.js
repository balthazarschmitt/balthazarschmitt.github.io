import { defineConfig } from 'vite';
import { readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, 'site');
// every generated page (site/index.html, site/<route>/index.html) is a build entry
const pages = { index: path.join(root, 'index.html') };
for (const d of readdirSync(root, { withFileTypes: true }))
  if (d.isDirectory() && existsSync(path.join(root, d.name, 'index.html'))) pages[d.name] = path.join(root, d.name, 'index.html');

export default defineConfig({
  root,
  base: process.env.BASE || '/',
  publicDir: path.resolve(import.meta.dirname, 'public'),
  build: { outDir: path.resolve(import.meta.dirname, 'dist'), emptyOutDir: true, rollupOptions: { input: pages } },
  server: { port: 5173 },
});
