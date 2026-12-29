// Copies the single-threaded lite Stockfish build into public/engine/.
// Names stay unchanged: the JS locates the .wasm next to itself by name.
// Only this build is shipped; the full builds are ~99 MB each.
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'stockfish', 'bin');
const dest = join(root, 'public', 'engine');
const files = ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm'];

mkdirSync(dest, { recursive: true });
for (const f of files) {
  const from = join(src, f);
  const to = join(dest, f);
  let fresh = false;
  try {
    fresh = statSync(to).size === statSync(from).size;
  } catch {
    /* not copied yet */
  }
  if (!fresh) copyFileSync(from, to);
}
console.log(`engine: ${files.join(', ')} -> public/engine/`);
