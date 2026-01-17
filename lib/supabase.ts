import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

// These are public keys - safe to expose in client code
// Replace with your actual Supabase project URL and anon key
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn(
    'Supabase credentials not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env'
  );
}

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    // Use chrome.storage for session persistence in extension context
    storage: {
      getItem: async (key: string) => {
        const result = await chrome.storage.local.get(key);
        return result[key] ?? null;
      },
      setItem: async (key: string, value: string) => {
        await chrome.storage.local.set({ [key]: value });
      },
      removeItem: async (key: string) => {
        await chrome.storage.local.remove(key);
      },
    },
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Helper to get current session
export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  console.log('getSession result:', { session: data.session ? 'exists' : 'null', error });

  if (error) {
    console.error('Error getting session:', error);
    return null;
  }

  // If no session, try to refresh from storage
  if (!data.session) {
    console.log('No session, checking storage...');
    const storageKey = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
    const stored = await chrome.storage.local.get(storageKey);
    console.log('Storage check:', storageKey, stored[storageKey] ? 'found' : 'not found');
  }

  return data.session;
}

// Helper to get access token for API calls
export async function getAccessToken(): Promise<string | null> {
  const session = await getSession();
  const token = session?.access_token ?? null;
  console.log('getAccessToken:', token ? 'token exists' : 'no token');
  return token;
}
