"use client"

import type { SessionRole } from "../../lib/access"
import { isSessionRole } from "../../lib/access"
import { USERS } from "../constants"
import { me, now } from "../engine"
import { getSessionRole, setFlagsCookie, setIdentity } from "../session"
import { getState, resetState, update } from "../store"
import { ok, type ActionResult } from "./result"

const SERVICE_UNAVAILABLE_ERROR = "We can't sign you in right now. Try again shortly."

/*
 * Sign-in now goes through same-origin Route Handlers
 * (`app/api/auth/login`, `app/api/auth/verify-code`), not apps/api
 * directly - the second one sets the real session as an HttpOnly cookie
 * server-side and returns only `{ok, role, email, sub}`, never the raw
 * token (docs/adr/0011).
 */

/**
 * Step 1 of sign-in: email and password, checked against the real identity
 * service (apps/api). On success returns the pending token binding this
 * attempt to the six-digit code step below - safe for the client to hold
 * (it's an opaque id, not the code itself; see fix/mfa-code-not-in-client-token).
 */
export async function checkCredentials(email: string, password: string): Promise<{ ok: true; pendingToken: string } | { ok: false; error: string }> {
  let body: unknown
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    })
    if (!res.ok) return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
  }
  const result = body as { ok: boolean; pendingToken?: string; error?: string }
  if (!result.ok || !result.pendingToken) return { ok: false, error: result.error ?? SERVICE_UNAVAILABLE_ERROR }
  return { ok: true, pendingToken: result.pendingToken }
}

/**
 * Step 2: the six-digit authenticator code, checked against the real
 * identity service (apps/api). On success, `api/auth/verify-code` sets the
 * real session token as an HttpOnly cookie and returns the non-secret
 * identity fields this client stores for its own UI purposes.
 */
export async function verifyCode(pendingToken: string, code: string): Promise<{ ok: true; role: SessionRole } | { ok: false; error: string }> {
  let body: unknown
  try {
    const res = await fetch("/api/auth/verify-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pendingToken, code: code.trim() }),
    })
    if (!res.ok) return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
  }
  const result = body as { ok: boolean; role?: string; email?: string; sub?: string; error?: string }
  if (!result.ok) return { ok: false, error: result.error ?? SERVICE_UNAVAILABLE_ERROR }
  if (!isSessionRole(result.role) || !result.email) return { ok: false, error: SERVICE_UNAVAILABLE_ERROR }
  const role = result.role
  update((s) => {
    s.audit.unshift({ tenantId: s.tenantId, when: now(s), who: USERS[role].name, role: USERS[role].title, what: "Signed in (SSO + MFA)", target: "" })
  })
  setIdentity({ sub: result.sub ?? role, role, email: result.email })
  setFlagsCookie(getState().flags)
  return { ok: true, role }
}

export async function signOut(): Promise<ActionResult> {
  const role = getSessionRole()
  if (role) update((s) => s.audit.unshift({ tenantId: s.tenantId, when: now(s), who: me(role).name, role: me(role).title, what: "Signed out", target: "" }))
  setIdentity(null)
  try {
    await fetch("/api/auth/logout", { method: "POST" })
  } catch {
    // Best-effort: the HttpOnly cookie's own expiry still bounds exposure.
  }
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
  update((s) => {
    s.audit.unshift({ tenantId: s.tenantId, when: now(s), who: me(role).name, role: me(role).title, what: `Refused: requested "${route}", outside this role. Blocked at the server, not just hidden in the menu.`, target: "" })
  })
  return ok()
}

export async function markNotificationsRead(ids: string[]): Promise<ActionResult> {
  const role = getSessionRole()
  if (!role) return ok()
  update((s) => {
    for (const id of ids) s.notifRead[`${role}:${id}`] = true
  })
  return ok()
}
