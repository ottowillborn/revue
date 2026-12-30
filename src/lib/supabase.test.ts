import { describe, expect, it } from 'vitest';
import { supabaseOrigin } from './supabase';

describe('supabaseOrigin', () => {
  it('accepts the forms people paste', () => {
    expect(supabaseOrigin('https://abc123.supabase.co')).toBe('https://abc123.supabase.co');
    expect(supabaseOrigin(' https://abc123.supabase.co/ ')).toBe('https://abc123.supabase.co');
    expect(supabaseOrigin('https://abc123.supabase.co/rest/v1/')).toBe('https://abc123.supabase.co');
    expect(supabaseOrigin('https://supabase.com/dashboard/project/abc123/settings/api')).toBe('https://abc123.supabase.co');
    expect(supabaseOrigin('http://127.0.0.1:54321/rest/v1')).toBe('http://127.0.0.1:54321');
  });
  it('rejects non-URLs', () => {
    expect(supabaseOrigin(undefined)).toBeNull();
    expect(supabaseOrigin('')).toBeNull();
    expect(supabaseOrigin('abc123')).toBeNull();
  });
});
