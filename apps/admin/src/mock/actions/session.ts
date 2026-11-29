"use client"

import { loginResponseSchema } from "@aim-ready/contracts"
import { z } from "zod"

import { API_BASE_URL } from "../constants"
import { log } from "../engine"
import { getSessionRole, setFlagsCookie, setIdentitySignedIn } from "../session"
import { getState, resetState, update } from "../store"
import type { RoleKey } from "../types"
import { ok, type ActionResult } from "./result"

const SERVICE_UNAVAILABLE_ERROR = "We can't sign you in right now. Try again shortly."

/** This app's own api/auth/verify-code route's response shape - never apps/api's raw shape, which includes the real token (see that route's doc comment). */
const localVerifyCodeResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), role: z.literal("admin") }),
  z.object({ ok: z.literal(false), error: z.string() }),
])

/**
 * Step 1 of sign-in: email and password, checked against the real identity
 * service (apps/api). On success returns the pending token binding this
 * attempt to the six-digit code step below.
 */
export async function checkCredentials(email: string, password: string): Promise<{ ok: true; pendingToken: string } | { ok: false; error: string }> {
  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password, appScope: "admin" }),
    })
    if (!res.ok) return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
  }
  const parsed = loginResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
  const result = parsed.data
  if (!result.ok) return { ok: false, error: result.error }
  if (result.kind !== "code-required") return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
  return { ok: true, pendingToken: result.pendingToken }
}

/**
 * Step 2: the six-digit authenticator code, checked against the real
 * identity service (apps/api) via this app's own `api/auth/verify-code`
 * route, which sets the real session as an HttpOnly cookie server-side and
 * returns only `{ok, role}` - this client never sees the raw token
 * (docs/adr/0011).
 */
export async function verifyCode(pendingToken: string, code: string): Promise<{ ok: true; role: RoleKey } | { ok: false; error: string }> {
  let body: unknown
  try {
    const res = await fetch("/api/auth/verify-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pendingToken, code: code.trim() }),
    })
    body = await res.json()
  } catch {
    return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
  }
  const parsed = localVerifyCodeResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
  const result = parsed.data
  if (!result.ok) return { ok: false, error: result.error }
  const role: RoleKey = "admin"
  update((s) => log(s, role, "Signed in (SSO + MFA)"))
  setIdentitySignedIn(true)
  setFlagsCookie(getState().flags)
  return { ok: true, role }
}

export async function signOut(): Promise<ActionResult> {
  const role = getSessionRole()
  if (role) update((s) => log(s, role, "Signed out"))
  try {
    await fetch("/api/auth/logout", { method: "POST" })
  } catch {
    // Best-effort: see setIdentitySignedIn()'s own doc comment for what
    // this leaves behind if the network call itself fails.
  }
  setIdentitySignedIn(false)
  return ok()
}

/** Restores the seed data; the user stays signed in. */
export async function resetDemoData(): Promise<ActionResult> {
  resetState()
  setFlagsCookie(getState().flags)
  return ok("Demo data reset")
}

/** Writes the refusal of a forbidden route to the audit log (once per visit). */
export async function logRefusal(route: string): Promise<ActionResult> {
  const role = getSessionRole()
  if (!role) return ok()
  update((s) => log(s, role, `Refused: requested "${route}", outside this role. Blocked at the server, not just hidden in the menu.`))
  return ok()
}
