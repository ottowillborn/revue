import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * The project's API origin from whatever was pasted into VITE_SUPABASE_URL:
 * "https://ref.supabase.co", the Data API URL with "/rest/v1/" on the end, or
 * the dashboard link "https://supabase.com/dashboard/project/ref". null when
 * it isn't a URL.
 */
export function supabaseOrigin(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const dashboard = /^\/dashboard\/project\/([a-z0-9]+)/.exec(url.pathname);
  if (/(^|\.)supabase\.com$/.test(url.hostname) && dashboard) return `https://${dashboard[1]}.supabase.co`;
  return url.origin;
}

/**
 * The Supabase client, or null when the build has no project configured
 * (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Without it ReVue works as
 * before and the account features stay hidden.
 */
const url = supabaseOrigin(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
        // Without a limit, a stalled connection leaves the page waiting for good.
        global: { fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(20_000) }) },
      })
    : null;

export const accountsEnabled = supabase !== null;

/** Whose session is stored in this browser, also when it has expired. */
export function storedUser(): { id: string; email: string | null } | null {
  if (!url) return null;
  try {
    // supabase-js's default key.
    const session = JSON.parse(localStorage.getItem(`sb-${new URL(url).hostname.split('.')[0]}-auth-token`) ?? 'null') as {
      user?: { id?: unknown; email?: unknown };
    } | null;
    const user = session?.user;
    return typeof user?.id === 'string' ? { id: user.id, email: typeof user.email === 'string' ? user.email : null } : null;
  } catch {
    return null;
  }
}
