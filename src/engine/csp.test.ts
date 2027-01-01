import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('the site’s security policy lets the engine start', () => {
  const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] };
  const csp = headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')!.value;
  // Workers fetch the .wasm from a blob (instance.ts) and compile it.
  expect(csp).toMatch(/connect-src [^;]*\bblob:/);
  expect(csp).toContain("'wasm-unsafe-eval'");
});
