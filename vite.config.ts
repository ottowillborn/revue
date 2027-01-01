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

/** Only played with "Extra sounds" on: kept for offline once fetched (scripts/sw.template.js), not for everyone. */
const ON_DEMAND = /\.mp3$/;

/** Parts of supabase-js the app doesn't use, about half of it. See the file. */
const UNUSED_SUPABASE = ['@supabase/realtime-js', '@supabase/storage-js', '@supabase/functions-js'].map((find) => ({
  find,
  replacement: join(import.meta.dirname, 'src/lib/supabaseUnused.ts'),
}));

/**
 * Writes dist/sw.js after the build: precaches every emitted file but the
 * extra sounds (including public/engine/*, which Vite copies verbatim) so the
 * app and engine work offline once loaded. The cache name is a hash of the
 * contents, and each file's hash lets an update skip what hasn't changed.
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
        .filter((f) => f !== 'sw.js' && !f.endsWith('.map') && !ON_DEMAND.test(f))
        .sort();
      const template = readFileSync(join(import.meta.dirname, 'scripts', 'sw.template.js'), 'utf8');
      const hash = createHash('sha256').update(template);
      const assets: Record<string, string> = {};
      for (const f of files) {
        const content = readFileSync(join(outDir, f));
        hash.update(f).update(content);
        // index.html is the app's own address.
        assets[f === 'index.html' ? './' : `./${f}`] = createHash('sha256').update(content).digest('hex').slice(0, 12);
      }
      const version = hash.digest('hex').slice(0, 12);
      const sw = template
        .replace('__VERSION__', version)
        .replace('__ASSETS__', JSON.stringify(assets, null, 2));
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
  resolve: { alias: UNUSED_SUPABASE },
  build: {
    // Short clips would become data: URLs, which the Content-Security-Policy doesn't let the app fetch.
    assetsInlineLimit: (file) => (ON_DEMAND.test(file) ? false : undefined),
    rolldownOptions: {
      output: {
        // Apart from the app's code, so a release doesn't make everyone fetch them again.
        codeSplitting: { groups: [{ name: 'vendor', test: /node_modules[\\/](react|react-dom|scheduler|zustand|@supabase)[\\/]/ }] },
      },
    },
    // The opening book is one ~750 kB (≈97 kB gzipped) lazy JSON chunk on purpose.
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 10_000,
    // So that supabaseUnused.ts is tested in place.
    server: { deps: { inline: [/@supabase/] } },
  },
});
