import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * The Supabase client, or null when the build has no project configured
 * (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Without it ReVue works as
 * before and the account features stay hidden.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        // Implicit flow: a magic link works even when opened in another browser than the one that asked for it.
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
      })
    : null;

export const accountsEnabled = supabase !== null;
