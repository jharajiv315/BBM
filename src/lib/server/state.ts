import { buildSeed, upgradeDB } from "@/data/seed";
import { createCore, type Core } from "@/lib/db/core";
import type { DB } from "@/lib/types";
import { runWithRetry, type Versioned } from "./retry";
import { getServiceClient } from "./supabase";
import { changeAuthPassword, syncAuthUser } from "./auth-sync";

/**
 * Shared state document in Supabase: one row (id=1) in public.bbm_state,
 * the same DB shape demo mode keeps in localStorage, minus passwords.
 * RLS is enabled with no policies, so only this service-role client can
 * read or write it; browsers only ever talk to /api/bbm.
 */

const stripPasswords = (db: DB): DB => ({
  ...db,
  users: db.users.map((u) => ({ ...u, password: "" })),
});

async function loadState(): Promise<Versioned<DB>> {
  const supabase = getServiceClient();
  if (!supabase) throw new Error("Backend is not configured.");
  const { data, error } = await supabase
    .from("bbm_state")
    .select("data, version")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(`Could not load shared data: ${error.message}`);
  if (data) {
    const db = data.data as DB;
    return { data: db.version === 3 ? db : upgradeDB(db), version: data.version as number };
  }
  // First run: seed automatically (sample employees/settings, no passwords).
  const seed = stripPasswords(buildSeed());
  const { data: inserted, error: insertError } = await supabase
    .from("bbm_state")
    .insert({ id: 1, data: seed, version: 1 })
    .select("data, version")
    .single();
  if (insertError) {
    // Another request seeded first; read theirs.
    const retry = await supabase
      .from("bbm_state")
      .select("data, version")
      .eq("id", 1)
      .single();
    if (retry.error) throw new Error(`Could not load shared data: ${retry.error.message}`);
    return { data: retry.data.data as DB, version: retry.data.version as number };
  }
  return { data: inserted.data as DB, version: inserted.version as number };
}

async function saveState(data: DB, expectedVersion: number): Promise<boolean> {
  const supabase = getServiceClient();
  if (!supabase) throw new Error("Backend is not configured.");
  const { data: rows, error } = await supabase
    .from("bbm_state")
    .update({
      data: stripPasswords(data),
      version: expectedVersion + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1)
    .eq("version", expectedVersion)
    .select("version");
  if (error) throw new Error(`Could not save shared data: ${error.message}`);
  return (rows?.length ?? 0) > 0;
}

export async function getStateVersion(): Promise<number> {
  return (await loadState()).version;
}

/**
 * Runs one core action against the shared document. `pendingLoginId` is the
 * waiting-screen request id the client holds; ownership is checked by the
 * caller against the verified identity before dispatch.
 */
export async function withState<R>(
  pendingLoginId: string | null,
  run: (core: Core, db: DB) => Promise<R>
): Promise<R> {
  return runWithRetry<DB, R>(
    loadState,
    saveState,
    async (loaded) => {
      let db = loaded;
      let dirty = false;
      let pending = pendingLoginId;
      const core = createCore({
        readDB: () => db,
        writeDB: (next) => {
          db = next;
          dirty = true;
        },
        session: {
          // Identity comes from the verified token, not a server session.
          getSessionUser: () => null,
          setSessionUser: () => undefined,
          clearSessionUser: () => undefined,
          getPendingLogin: () => pending,
          setPendingLogin: (id) => {
            pending = id;
          },
          clearPendingLogin: () => {
            pending = null;
          },
        },
        readOpenedGifts: () => [],
        writeOpenedGift: () => undefined,
        backend: true,
        syncAuthUser,
        changeAuthPassword,
      });
      const result = await run(core, db);
      return { result, dirty, data: db };
    }
  );
}
