import { getStateVersion, withState } from "@/lib/server/state";
import { getServiceClient, isBackendConfigured } from "@/lib/server/supabase";
import type { Core } from "@/lib/db/core";
import type { DB } from "@/lib/types";

/**
 * Single data endpoint for backend mode.
 *
 * POST { action, args } dispatches an allowlist of core actions. Identity is
 * always the verified Supabase Auth token owner, mapped by email to an
 * employee record; any actor id in args is discarded. GET ?version=1 returns
 * the state version for client polling; GET returns the caller's scope.
 */

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const fail = (error: string, status = 400) => json({ ok: false, error }, status);

/** Actions whose first core argument is the actor id (injected, never trusted). */
const ACTOR_ACTIONS = [
  "fetchScope",
  "checkOut",
  "checkInAgain",
  "decideLoginRequest",
  "correctAttendance",
  "applyLeave",
  "cancelLeave",
  "decideLeave",
  "saveUser",
  "changePassword",
  "saveSettings",
  "addHoliday",
  "deleteHoliday",
  "resetDemoData",
  "submitLateReason",
  "requestOffsite",
  "decideOffsite",
  "cancelOffsite",
  "requestOptionalHoliday",
  "decideOptionalHoliday",
  "cancelOptionalHoliday",
] as const;

type ActorAction = (typeof ACTOR_ACTIONS)[number];

async function verifiedEmail(request: Request): Promise<string | null> {
  const supabase = getServiceClient();
  if (!supabase) return null;
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.email) return null;
  return data.user.email.toLowerCase();
}

function employeeFor(db: DB, email: string) {
  return db.users.find((u) => u.email.toLowerCase() === email) ?? null;
}

export async function GET(request: Request) {
  if (!isBackendConfigured) return fail("Backend is not configured.", 503);
  const email = await verifiedEmail(request);
  if (!email) return fail("Your session is no longer valid. Please log in again.", 401);
  try {
    if (new URL(request.url).searchParams.has("version"))
      return json({ ok: true, result: { version: await getStateVersion() } });
    const scope = await withState(null, async (core, db) => {
      const me = employeeFor(db, email);
      return me ? core.fetchScope(me.id) : null;
    });
    return json({ ok: true, result: scope });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Something went wrong.", 500);
  }
}

export async function POST(request: Request) {
  if (!isBackendConfigured) return fail("Backend is not configured.", 503);
  const email = await verifiedEmail(request);
  if (!email) return fail("Your session is no longer valid. Please log in again.", 401);

  let action = "";
  let args: unknown[] = [];
  try {
    const body = (await request.json()) as { action?: unknown; args?: unknown };
    action = typeof body.action === "string" ? body.action : "";
    args = Array.isArray(body.args) ? body.args : [];
  } catch {
    return fail("Invalid request.");
  }

  try {
    const result = await withState(
      typeof args[0] === "string" &&
        ["getPendingLoginRequest", "cancelLoginRequest", "finalizeApprovedLogin"].includes(action)
        ? (args[0] as string)
        : null,
      async (core: Core, db: DB) => {
        const me = employeeFor(db, email);
        if (!me)
          throw new Error(
            "This login is not set up as an employee yet. Please contact the founder."
          );

        if (action === "beginLogin") {
          // Password already verified by Supabase Auth; email must be their own.
          return core.beginLogin(me.email, "");
        }
        if (action === "submitLocation")
          return core.submitLocation(me.id, args[0] as Parameters<Core["submitLocation"]>[1]);
        if (action === "requestRemoteLogin")
          return core.requestRemoteLogin(
            me.id,
            args[0] as Parameters<Core["requestRemoteLogin"]>[1],
            String(args[1] ?? ""),
            args[2] as Parameters<Core["requestRemoteLogin"]>[3]
          );
        if (
          action === "getPendingLoginRequest" ||
          action === "cancelLoginRequest" ||
          action === "finalizeApprovedLogin"
        ) {
          const req = db.loginRequests.find((r) => r.id === args[0]);
          if (!req || req.userId !== me.id) {
            if (action === "getPendingLoginRequest") return null;
            throw new Error("This request no longer exists.");
          }
          return core[action]();
        }
        if ((ACTOR_ACTIONS as readonly string[]).includes(action)) {
          const fn = core[action as ActorAction] as (
            actorId: string,
            ...rest: unknown[]
          ) => Promise<unknown>;
          return fn(me.id, ...args);
        }
        throw new Error("Unknown action.");
      }
    );
    return json({ ok: true, result: result ?? null });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Something went wrong. Please try again.");
  }
}
