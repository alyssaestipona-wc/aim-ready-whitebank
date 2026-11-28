"use client"

import { registerResponseSchema } from "@aim-ready/contracts"

import { setSessionCookie } from "@/lib/session-cookie"
import { API_BASE_URL } from "@/mock/config"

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
    const res = await fetch(`${API_BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = registerResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  setSessionCookie(parsed.data.token)
  return { ok: true, data: { email: parsed.data.email } }
}
