"use client";

/**
 * THE DATA LAYER (client facade).
 *
 * UI code imports the async functions in this file and never touches storage
 * directly. Two modes, same signatures:
 *  - Demo mode (no Supabase env vars): business logic in core.ts runs in the
 *    browser against a localStorage state document, with demo passwords.
 *  - Backend mode (NEXT_PUBLIC_SUPABASE_URL + ANON_KEY set): sign-in is real
 *    Supabase Auth; every data call goes to POST /api/bbm, where the server
 *    verifies the access token and runs the same core logic against the
 *    shared state document in Supabase. Actor ids passed by the UI are
 *    ignored server-side; identity always comes from the token.
 */
import { getSupabaseClient, isBackendMode } from "@/lib/supabase-client";
import type { Coords, Scope, Settings } from "@/lib/types";
import {
  createCore,
  type CorrectionInput,
  type LeaveInput,
  type LocationResult,
  type LoginStep,
  type OffsiteInput,
  type UserInput,
} from "./core";
import * as session from "./session";
import { readDB, readOpenedGifts, subscribe as subscribeLocal, writeDB, writeOpenedGift } from "./store";

export { isBackendMode };
export type { CorrectionInput, LeaveInput, LocationResult, LoginStep, OffsiteInput, UserInput };

const demo = createCore({
  readDB,
  writeDB,
  session,
  readOpenedGifts,
  writeOpenedGift,
});

/* ------------------------------------------------------------------ */
/* Backend transport                                                   */
/* ------------------------------------------------------------------ */

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

async function accessToken(): Promise<string> {
  const supabase = getSupabaseClient();
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  if (!data.session) throw new Error("Your session is no longer valid. Please log in again.");
  return data.session.access_token;
}

const READ_ACTIONS = new Set(["fetchScope", "getPendingLoginRequest", "beginLogin"]);

async function api<T>(action: string, args: unknown[] = []): Promise<T> {
  const token = await accessToken();
  const res = await fetch("/api/bbm", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, args }),
  });
  const body = (await res.json().catch(() => null)) as
    | { ok: true; result: T }
    | { ok: false; error: string }
    | null;
  if (!body) throw new Error("Something went wrong. Please try again.");
  if (!body.ok) throw new Error(body.error);
  if (!READ_ACTIONS.has(action)) emit(); // own writes refresh the shell immediately
  return body.result;
}

/**
 * Change notifications. Demo mode: localStorage/BroadcastChannel.
 * Backend mode: poll the state version every 5s and on tab focus; notify
 * only when it actually changed, so approvals from other devices appear.
 */
export function subscribe(fn: () => void) {
  if (!isBackendMode) return subscribeLocal(fn);
  listeners.add(fn);
  let lastVersion: number | null = null;
  let stopped = false;
  const check = async () => {
    try {
      const token = await accessToken();
      const res = await fetch("/api/bbm?version=1", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json().catch(() => null)) as
        | { ok: true; result: { version: number } }
        | null;
      if (!body?.ok || stopped) return;
      if (lastVersion !== null && body.result.version !== lastVersion) emit();
      lastVersion = body.result.version;
    } catch {
      // Not signed in yet, or offline; the next poll retries.
    }
  };
  void check();
  const timer = setInterval(check, 5000);
  const onFocus = () => void check();
  window.addEventListener("focus", onFocus);
  return () => {
    stopped = true;
    listeners.delete(fn);
    clearInterval(timer);
    window.removeEventListener("focus", onFocus);
  };
}

/* ------------------------------------------------------------------ */
/* Sign in                                                             */
/* ------------------------------------------------------------------ */

export async function listDemoAccounts() {
  if (isBackendMode) {
    // Client showcase: updated real credentials shown on the login page,
    // same as the old demo accounts list. Remove before real client use.
    return [
      { name: "Junaid S. Khan", title: "Founder", role: "super_admin" as const, email: "junaid@berryblast.demo", password: "BBM-YYwo6piSrBvj!" },
      { name: "Vikas T. Gupta", title: "Co-Founder", role: "employee" as const, email: "vikas@berryblast.demo", password: "demo123" },
      { name: "Meet A. Buddhadev", title: "Brand Director", role: "employee" as const, email: "meet@berryblast.demo", password: "demo123" },
      { name: "Manan Dave", title: "Growth Partner", role: "employee" as const, email: "manan@berryblast.demo", password: "demo123" },
      { name: "Riddhi Bose", title: "Creative & Operation Head", role: "employee" as const, email: "riddhi@berryblast.demo", password: "demo123" },
      { name: "Shubham Gupta", title: "Meta Expert", role: "employee" as const, email: "shubham@berryblast.demo", password: "demo123" },
      { name: "Zeeshan Shaikh", title: "Senior Social Media Expert", role: "employee" as const, email: "zeeshan@berryblast.demo", password: "demo123" },
    ];
  }
  return demo.listDemoAccounts();
}

export async function beginLogin(email: string, password: string): Promise<LoginStep> {
  if (!isBackendMode) return demo.beginLogin(email, password);
  const supabase = getSupabaseClient()!;
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error("Incorrect email or password.");
  const step = await api<LoginStep>("beginLogin", [email.trim()]);
  // The local "entered" flag mirrors demo session semantics: a Supabase Auth
  // session alone does not open the app until location/approval lets them in.
  if (step.step === "in") session.setSessionUser(step.user.id);
  if (step.step === "waiting") session.setPendingLogin(step.request.id);
  return step;
}

export async function submitLocation(userId: string, coords: Coords): Promise<LocationResult> {
  if (!isBackendMode) return demo.submitLocation(userId, coords);
  const result = await api<LocationResult>("submitLocation", [coords]);
  if (result.step === "in") {
    const scope = await api<Scope | null>("fetchScope");
    if (scope) session.setSessionUser(scope.me.id);
  }
  return result;
}

export async function requestRemoteLogin(
  userId: string,
  coords: Coords | null,
  reason: string,
  reasonCategory: Parameters<typeof demo.requestRemoteLogin>[3] = "other"
) {
  if (!isBackendMode) return demo.requestRemoteLogin(userId, coords, reason, reasonCategory);
  const request = await api<Awaited<ReturnType<typeof demo.requestRemoteLogin>>>(
    "requestRemoteLogin",
    [coords, reason, reasonCategory]
  );
  session.setPendingLogin(request.id);
  return request;
}

export async function getPendingLoginRequest() {
  if (!isBackendMode) return demo.getPendingLoginRequest();
  const id = session.getPendingLogin();
  if (!id) return null;
  const info = await api<Awaited<ReturnType<typeof demo.getPendingLoginRequest>>>(
    "getPendingLoginRequest",
    [id]
  );
  if (!info) session.clearPendingLogin();
  return info;
}

export async function cancelLoginRequest() {
  if (!isBackendMode) return demo.cancelLoginRequest();
  const id = session.getPendingLogin();
  if (id) await api("cancelLoginRequest", [id]).catch(() => undefined);
  session.clearPendingLogin();
  await getSupabaseClient()?.auth.signOut().catch(() => undefined);
}

export async function dismissPendingLogin() {
  if (!isBackendMode) return demo.dismissPendingLogin();
  session.clearPendingLogin();
  await getSupabaseClient()?.auth.signOut().catch(() => undefined);
}

export async function finalizeApprovedLogin() {
  if (!isBackendMode) return demo.finalizeApprovedLogin();
  const id = session.getPendingLogin();
  const scope = await api<Scope | null>("fetchScope");
  await api("finalizeApprovedLogin", [id]);
  if (scope) session.setSessionUser(scope.me.id);
  session.clearPendingLogin();
}

export async function getSessionUserId() {
  if (!isBackendMode) return demo.getSessionUserId();
  const entered = session.getSessionUser();
  if (!entered) return null;
  const supabase = getSupabaseClient()!;
  const { data } = await supabase.auth.getSession();
  return data.session ? entered : null;
}

export async function signOut() {
  if (!isBackendMode) return demo.signOut();
  session.clearSessionUser();
  session.clearPendingLogin();
  await getSupabaseClient()?.auth.signOut().catch(() => undefined);
}

/* ------------------------------------------------------------------ */
/* Reading and actions: actor id is verified server-side from token    */
/* ------------------------------------------------------------------ */

export async function fetchScope(actorId: string): Promise<Scope | null> {
  if (!isBackendMode) return demo.fetchScope(actorId);
  const scope = await api<Scope | null>("fetchScope");
  if (scope) session.setSessionUser(scope.me.id);
  return scope;
}

const remote =
  <A extends unknown[], R>(action: string, local: (...args: A) => Promise<R>) =>
  async (...args: A): Promise<R> =>
    isBackendMode ? api<R>(action, args.slice(1)) : local(...args);

export const checkOut = remote("checkOut", demo.checkOut);
export const checkInAgain = remote("checkInAgain", demo.checkInAgain);
export const decideLoginRequest = remote("decideLoginRequest", demo.decideLoginRequest);
export const correctAttendance = remote("correctAttendance", demo.correctAttendance);
export const applyLeave = remote("applyLeave", demo.applyLeave);
export const cancelLeave = remote("cancelLeave", demo.cancelLeave);
export const decideLeave = remote("decideLeave", demo.decideLeave);
export const saveUser = remote("saveUser", demo.saveUser);
export const changePassword = remote("changePassword", demo.changePassword);
export const saveSettings = remote("saveSettings", demo.saveSettings) as (
  actorId: string,
  input: Settings
) => Promise<void>;
export const addHoliday = remote("addHoliday", demo.addHoliday);
export const deleteHoliday = remote("deleteHoliday", demo.deleteHoliday);
export const resetDemoData = remote("resetDemoData", demo.resetDemoData);
export const submitLateReason = remote("submitLateReason", demo.submitLateReason);
export const requestOffsite = remote("requestOffsite", demo.requestOffsite);
export const decideOffsite = remote("decideOffsite", demo.decideOffsite);
export const cancelOffsite = remote("cancelOffsite", demo.cancelOffsite);
export const requestOptionalHoliday = remote("requestOptionalHoliday", demo.requestOptionalHoliday);
export const decideOptionalHoliday = remote("decideOptionalHoliday", demo.decideOptionalHoliday);
export const cancelOptionalHoliday = remote("cancelOptionalHoliday", demo.cancelOptionalHoliday);

/* Gift state is per-device in both modes, exactly as before. */
export async function hasGiftWaiting(actorId: string) {
  return demo.hasGiftWaiting(actorId);
}

export async function markGiftOpened(actorId: string) {
  return demo.markGiftOpened(actorId);
}
