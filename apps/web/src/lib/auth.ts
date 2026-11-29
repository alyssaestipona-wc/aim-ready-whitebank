"use client"

import { setIdentityCookie } from "@/lib/session-cookie"

/*
 * Real self-service borrower registration - distinct from `mock/actions.ts`'s
 * `signIn()`, which only ever recognizes the two seeded fixture borrowers in
 * its own `BORROWERS` dict. A newly-registered borrower's real session works
 * immediately with every real screen (`/my-applications`), but the existing
 * simulated post-apply screens (home/loan/offer/inbox) won't recognize them -
 * a known, named limitation (see design.md of `borrower-registration`), not
 * a silent bug: extending the simulated `BORROWERS` dict is out of scope here.
 */

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const UNAVAILABLE_ERROR = "We can't create your account right now. Try again shortly."

export async function register(input: {
  email: string
  password: string
  name: string
  age: number
}): Promise<Result<{ email: string }>> {
  let body: unknown
  try {
    // Same-origin route: sets the real session as an HttpOnly cookie
    // server-side and returns only `{ok, email}`, never the raw token
    // (api/auth/register).
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    })
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const result = body as { ok: boolean; email?: string; error?: string }
  if (!result.ok || !result.email) return { ok: false, error: result.error ?? UNAVAILABLE_ERROR }
  setIdentityCookie(result.email)
  return { ok: true, data: { email: result.email } }
}
