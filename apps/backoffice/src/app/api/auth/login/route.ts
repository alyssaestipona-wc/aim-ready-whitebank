import { NextResponse, type NextRequest } from "next/server"
import { loginResponseSchema } from "@aim-ready/contracts"

import { API_BASE_URL } from "@/mock/constants"

const SERVICE_UNAVAILABLE_ERROR = "We can't sign you in right now. Try again shortly."

/*
 * Server-side step 1 of staff sign-in: calls apps/api's real /auth/login
 * and relays only the pending-login token (an opaque id, not a bearer
 * capability - see fix/mfa-code-not-in-client-token) back to the client.
 * The real session token isn't issued until the code step below succeeds.
 */
export async function POST(request: NextRequest) {
  const { email, password } = (await request.json()) as { email?: string; password?: string }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, appScope: "staff" }),
    })
    if (!res.ok) return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })
    body = await res.json()
  } catch {
    return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })
  }

  const parsed = loginResponseSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })
  const result = parsed.data
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error })
  if (result.kind !== "code-required") return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })

  return NextResponse.json({ ok: true, pendingToken: result.pendingToken })
}
