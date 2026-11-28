import { isSupabaseConfigured } from "@/lib/env";
import { LocalBackend } from "./localBackend";
import { SupabaseBackend } from "./supabaseBackend";
import type { Backend } from "./types";

/**
 * Returns the backend for this session.
 * Configured Supabase → real backend; otherwise the local demo backend.
 * Construction failures propagate instead of silently falling back.
 */
export function createBackend(): Backend {
  if (isSupabaseConfigured) {
    return new SupabaseBackend();
  }
  return new LocalBackend();
}
