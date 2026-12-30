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
        // PKCE: Google sends back a one-time code (not tokens) that this browser exchanges.
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
      })
    : null;

export const accountsEnabled = supabase !== null;
