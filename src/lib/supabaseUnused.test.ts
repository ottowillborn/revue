import { createClient, RealtimeClient } from '@supabase/supabase-js';
import { expect, it } from 'vitest';
import * as unused from './supabaseUnused';

it('leaves supabase-js working for accounts and tables without its unused parts', async () => {
  expect(RealtimeClient).toBe(unused.RealtimeClient);
  const seen: string[] = [];
  const user = { id: 'u1', email: 'a@b.c' };
  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input instanceof Request ? input.url : input));
    seen.push(`${pathname} ${new Headers(init?.headers).get('authorization')}`);
    const body = pathname.endsWith('/token') ? { access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user } : pathname.startsWith('/rest/') ? [{ id: 'u1' }] : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const client = createClient('https://x.supabase.co', 'key', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fakeFetch } });
  const events: string[] = [];
  client.auth.onAuthStateChange((event) => void events.push(event));
  expect((await client.auth.signInWithPassword({ email: 'a@b.c', password: 'x' })).error).toBeNull();
  expect((await client.from('profiles').select('*')).data).toEqual([{ id: 'u1' }]);
  expect(seen.at(-1)).toBe('/rest/v1/profiles Bearer a.b.c');
  await client.auth.signOut({ scope: 'local' });
  expect(events).toContain('SIGNED_IN');
  expect(events.at(-1)).toBe('SIGNED_OUT');
});
