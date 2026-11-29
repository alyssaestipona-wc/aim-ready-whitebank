"use client"

/**
 * The real session token is never readable here - it lives only in an
 * HttpOnly cookie set server-side by `api/auth/verify-code`, which
 * `src/proxy.ts` and `api/proxy/[...path]` verify server-side on every
 * request (docs/adr/0011). This module only tracks a non-secret "signed in
 * as admin" marker (`IDENTITY_COOKIE`) for UI rendering - it is never the
 * access-control boundary.
 */
import { useSyncExternalStore } from "react"

import { FLAGS_COOKIE, IDENTITY_COOKIE } from "../lib/access"
import type { RoleKey } from "./types"

export { FLAGS_COOKIE }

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

export function getSessionRole(): RoleKey | null {
  return readCookie(IDENTITY_COOKIE) === "admin" ? "admin" : null
}

/**
 * Writes the non-secret identity cookie and notifies listeners. Call after
 * `api/auth/verify-code` (sign-in) or `api/auth/logout` (sign-out)
 * responds - those routes only set/clear the real HttpOnly cookie
 * server-side, so this is what actually updates this tab's UI. Signing out
 * always clears this locally regardless of whether the network call to
 * `api/auth/logout` itself succeeded, so the UI never gets stuck looking
 * signed in; in that failure case the real HttpOnly cookie outlives this
 * tab's UI state until its own expiry, but that never grants the UI
 * anything back - `src/proxy.ts`/`api/proxy/*` only ever trust the real
 * cookie, never this one.
 */
export function setIdentitySignedIn(signedIn: boolean): void {
  writeCookie(IDENTITY_COOKIE, signedIn ? "admin" : null)
  for (const l of listeners) l()
}

/**
 * Test-only: signs in without the real identity service, by writing only
 * the non-secret identity cookie - a no-op outside `NODE_ENV=test` so it
 * can never substitute for the real sign-in path in a running app.
 */
export function setSessionRole(role: RoleKey | null): void {
  if (process.env.NODE_ENV !== "test") return
  setIdentitySignedIn(!!role)
}

/** Mirrors module flags into a cookie so the server-side route check can see them. */
export function setFlagsCookie(flags: { ai: boolean }): void {
  writeCookie(FLAGS_COOKIE, flags.ai ? "ai" : "")
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useSessionRole(): RoleKey | null {
  return useSyncExternalStore(subscribe, getSessionRole, () => null)
}
