import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase clients. The service-role key bypasses RLS and must
 * never reach the browser: only import this from route handlers / server code.
 * Returns null when env vars are absent (demo mode).
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const isBackendConfigured = Boolean(url && anonKey && serviceRoleKey);

let service: SupabaseClient | null = null;
let anon: SupabaseClient | null = null;

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

export function getServiceClient(): SupabaseClient | null {
  if (!url || !serviceRoleKey) return null;
  if (!service) service = createClient(url, serviceRoleKey, noSession);
  return service;
}

export function getAnonClient(): SupabaseClient | null {
  if (!url || !anonKey) return null;
  if (!anon) anon = createClient(url, anonKey, noSession);
  return anon;
}
