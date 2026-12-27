"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client (anon key). Used only for Supabase Auth sign-in;
 * all data goes through /api/bbm so the state table is never exposed.
 * Null in demo mode (env vars absent).
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isBackendMode = Boolean(url && anonKey);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isBackendMode) return null;
  if (!client) client = createClient(url!, anonKey!);
  return client;
}
