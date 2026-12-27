import type { AuthSyncInput } from "@/lib/db/core";
import { getAnonClient, getServiceClient } from "./supabase";

/**
 * Keeps Supabase Auth users in step with employee records. Employees are
 * keyed by email; the state document never stores passwords.
 */

async function findAuthUserId(email: string): Promise<string | null> {
  const supabase = getServiceClient();
  if (!supabase) throw new Error("Backend is not configured.");
  const wanted = email.toLowerCase();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Could not read auth users: ${error.message}`);
    const found = data.users.find((u) => u.email?.toLowerCase() === wanted);
    if (found) return found.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

export async function syncAuthUser(input: AuthSyncInput): Promise<void> {
  const supabase = getServiceClient();
  if (!supabase) throw new Error("Backend is not configured.");
  const banDuration = input.active ? "none" : "876000h"; // ~100 years

  let id =
    (input.previousEmail ? await findAuthUserId(input.previousEmail) : null) ??
    (await findAuthUserId(input.email));

  if (!id) {
    if (!input.password)
      throw new Error(
        "Set a password for this employee so their login can be created."
      );
    const { data, error } = await supabase.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
    });
    if (error) {
      // Created concurrently or already existed: fall through to update.
      id = await findAuthUserId(input.email);
      if (!id) throw new Error(`Could not create login: ${error.message}`);
    } else {
      id = data.user.id;
    }
  }

  const { error } = await supabase.auth.admin.updateUserById(id, {
    email: input.email,
    email_confirm: true,
    ban_duration: banDuration,
    ...(input.password ? { password: input.password } : {}),
  });
  if (error) throw new Error(`Could not update login: ${error.message}`);
}

export async function changeAuthPassword(
  email: string,
  current: string,
  next: string
): Promise<void> {
  const anon = getAnonClient();
  const service = getServiceClient();
  if (!anon || !service) throw new Error("Backend is not configured.");
  const { error: verifyError } = await anon.auth.signInWithPassword({
    email,
    password: current,
  });
  if (verifyError) throw new Error("Current password is incorrect.");
  const id = await findAuthUserId(email);
  if (!id) throw new Error("Login not found. Please contact the founder.");
  const { error } = await service.auth.admin.updateUserById(id, { password: next });
  if (error) throw new Error(`Could not update password: ${error.message}`);
}
