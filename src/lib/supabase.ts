import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  isSupabaseConfigured,
} from "@/lib/env";
import { BACKEND_ERROR_CODES, BackendError } from "@/lib/backend/types";

export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // HashRouter owns the URL; Supabase must not parse auth fragments.
        detectSessionInUrl: false,
      },
    })
  : null;

let sessionPromise: Promise<void> | null = null;

/**
 * Maps PostgREST, Realtime, and Auth failures to the backend error contract.
 * Raw messages are preserved on the error object but never rendered by the UI;
 * `getErrorMessage` maps only the code.
 */
export function mapSupabaseError(error: unknown): BackendError {
  if (error instanceof BackendError) return error;

  const message = error instanceof Error ? error.message : String(error ?? "");

  for (const code of BACKEND_ERROR_CODES) {
    if (message.includes(code)) return new BackendError(code);
  }

  if (/anonymous.*disabled|anonymous sign-?ins?.*disabled/i.test(message)) {
    return new BackendError("AUTH_DISABLED");
  }

  if (/not authenticated|jwt|auth/i.test(message)) {
    return new BackendError("AUTH_REQUIRED");
  }

  if (/fetch|network|failed to fetch/i.test(message)) {
    return new BackendError("NETWORK");
  }

  return new BackendError("UNKNOWN", message);
}

/**
 * Ensures an anonymous session exists. The promise is cached so concurrent
 * callers share a single sign-in; a failure clears the cache to allow retries.
 */
export function ensureAnonymousSession(
  client: SupabaseClient | null = supabase,
): Promise<void> {
  if (!client) return Promise.reject(new BackendError("AUTH_REQUIRED"));

  if (!sessionPromise) {
    sessionPromise = (async () => {
      const { data, error } = await client.auth.getSession();
      if (error) throw mapSupabaseError(error);

      if (!data.session) {
        const { error: signInError } = await client.auth.signInAnonymously();
        if (signInError) throw mapSupabaseError(signInError);
      }
    })().catch((error: unknown) => {
      sessionPromise = null;
      throw error;
    });
  }

  return sessionPromise;
}
