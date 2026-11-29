"use client"

/**
 * The real session bearer token lives only in a server-side HttpOnly cookie
 * (`SESSION_COOKIE`), set by `app/api/auth/verify-code/route.ts` and read by
 * `src/proxy.ts`/`app/api/proxy/[...path]/route.ts` - never reachable from
 * this (or any) client-side code (docs/adr/0011, fixing the whole-app bug
 * scan's "session token stealable via XSS" finding).
 *
 * This module only manages a separate, non-secret "identity" cookie
 * (`IDENTITY_COOKIE`) carrying `{sub, role, email}` for this app's own UI
 * purposes (which nav to render, the self-approval display shortcut on the
 * live case screen). It carries no bearer capability - a tampered value
 * only misleads this app's own client-side rendering; `src/proxy.ts` and
 * `app/api/proxy/[...path]/route.ts` always re-derive role/sub from the
 * real HttpOnly token, server-side, on every request.
 */
import { useSyncExternalStore } from "react"

import { FLAGS_COOKIE, isSessionRole, SESSION_COOKIE, type SessionRole } from "../lib/access"

export { FLAGS_COOKIE, SESSION_COOKIE }

const IDENTITY_COOKIE = "wbl_staff_identity"

type Identity = { sub: string; role: SessionRole; email: string }

const listeners = new Set<() => void>()

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`))
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null
}

function writeCookie(name: string, value: string | null): void {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : ""
  document.cookie = value === null ? `${name}=; Path=/; Max-Age=0; SameSite=Lax${secure}` : `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax${secure}`
}

export function getIdentity(): Identity | null {
  const raw = readCookie(IDENTITY_COOKIE)
  if (!raw) return null
  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof payload !== "object" || payload === null) return null
  const { sub, role, email } = payload as Record<string, unknown>
  if (typeof sub !== "string" || typeof email !== "string" || typeof role !== "string" || !isSessionRole(role)) return null
  return { sub, role, email }
}

/** Sets or clears the non-secret identity cookie; notifies `useSessionRole` subscribers. */
export function setIdentity(identity: Identity | null): void {
  writeCookie(IDENTITY_COOKIE, identity ? JSON.stringify(identity) : null)
  for (const l of listeners) l()
}

export function getSessionRole(): SessionRole | null {
  return getIdentity()?.role ?? null
}

/**
 * Test-only: signs in as `role` directly, without the real identity
 * service, by writing the identity cookie `useSessionRole`/`getSessionRole`
 * already read - no HttpOnly cookie or network round-trip needed, since
 * this never has to carry a real bearer capability. `sub` is the role name
 * itself, matching this build's existing test fixtures (e.g. a mocked
 * `recommendation.by: "approver"` matching the signed-in "approver" role).
 * A no-op outside `NODE_ENV=test` so it can never substitute for the real
 * sign-in path in a running app.
 */
export function setSessionRole(role: SessionRole | null): void {
  if (process.env.NODE_ENV !== "test") return
  setIdentity(role ? { sub: role, role, email: `${role}@kalinawbank.ph` } : null)
}

/** Mirrors module flags into a cookie so the server-side route check can see them. */
export function setFlagsCookie(flags: { ai: boolean }): void {
  writeCookie(FLAGS_COOKIE, flags.ai ? "ai" : "")
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useSessionRole(): SessionRole | null {
  return useSyncExternalStore(subscribe, getSessionRole, () => null)
}
