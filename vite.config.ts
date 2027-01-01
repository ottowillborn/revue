/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

/** Changes with the code that turns evaluations into reviews, stats and puzzles; results saved by other code are rebuilt. */
function reviewHash(): string {
  const files = ['src/lib/review', 'src/lib/train', 'src/engine'].flatMap(listFiles);
  const hash = createHash('sha256');
  for (const f of [...files, 'src/lib/stats.ts', 'src/lib/pgn.ts', 'src/lib/chessutil.ts', 'src/data/openings.json'].sort()) {
    if (!f.endsWith('.test.ts')) hash.update(readFileSync(f));
  }
  return hash.digest('hex').slice(0, 12);
}

/**
 * Writes dist/sw.js after the build: precaches every emitted file (including
 * public/engine/*, which Vite copies verbatim) so the app and engine work
 * offline once loaded. The cache name is a hash of the contents.
 */
function offlineServiceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'revue-offline-sw',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const files = listFiles(outDir)
        .map((f) => relative(outDir, f).split(sep).join('/'))
        .filter((f) => f !== 'sw.js' && !f.endsWith('.map'))
        .sort();
      const template = readFileSync(join(import.meta.dirname, 'scripts', 'sw.template.js'), 'utf8');
      const hash = createHash('sha256').update(template);
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      const sw = template
        .replace('__VERSION__', version)
        .replace('__ASSETS__', JSON.stringify(['./', ...files.map((f) => `./${f}`)], null, 2));
      writeFileSync(join(outDir, 'sw.js'), sw);
      this.info(`service worker: precaching ${files.length} files (v${version})`);
    },
  };
}

const pkg = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8')) as { version: string };

export default defineConfig({
  plugins: [react(), tailwindcss(), offlineServiceWorker()],
  // The release workflow bumps package.json, so the deployed build shows its own version.
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __REVIEW_HASH__: JSON.stringify(reviewHash()) },
  // The engine lives in public/engine/ and is loaded with `new Worker()` from
  // its public URL, so Vite never processes it.
  build: {
    // The opening book is one ~750 kB (≈97 kB gzipped) lazy JSON chunk on purpose.
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 10_000,
  },
});
