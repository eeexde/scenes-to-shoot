import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | undefined;

function getClient(): SupabaseClient {
  if (!client) {
    const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error('Supabase env vars not set');
    client = createClient(url, key, {
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
  }
  return client;
}

/** Signs in anonymously on first use; the session is persisted by AsyncStorage. */
async function ensureSession(c: SupabaseClient): Promise<void> {
  const { data } = await c.auth.getSession();
  if (data.session) return;
  const { error } = await c.auth.signInAnonymously();
  if (error) throw error;
}

export interface DraftRequest {
  images: string[];
  caption?: string;
  link?: string;
}

/** Calls the draft-card edge function. Throws on transport failure. */
export async function invokeDraft(body: DraftRequest): Promise<unknown> {
  const c = getClient();
  await ensureSession(c);
  const { data, error } = await c.functions.invoke('draft-card', { body });
  if (error) {
    // Non-2xx responses still carry our { error } JSON in error.context.
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        return await ctx.json();
      } catch {
        /* fall through */
      }
    }
    throw error;
  }
  return data;
}
