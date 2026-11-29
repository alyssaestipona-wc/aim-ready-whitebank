import { NextResponse, type NextRequest } from "next/server"
import { verifyCodeResponseSchema } from "@aim-ready/contracts"

import { API_BASE_URL } from "@/mock/constants"
import { SESSION_COOKIE } from "@/lib/access"
import { verifySessionToken } from "@/lib/session-token"

const SERVICE_UNAVAILABLE_ERROR = "We can't sign you in right now. Try again shortly."

/*
 * Server-side step 2 of staff sign-in: calls apps/api's real
 * /auth/verify-code and, on success, sets the real session token as an
 * HttpOnly cookie via this response's own Set-Cookie header - only a
 * server can do that (docs/adr/0011). The client receives only the
 * non-secret identity fields (`role`, `email`, `sub`) it needs for its own
 * UI, never the raw token.
 */
export async function POST(request: NextRequest) {
  const { pendingToken, code } = (await request.json()) as { pendingToken?: string; code?: string }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/auth/verify-code`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pendingToken, code }),
    })
    if (!res.ok) return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })
    body = await res.json()
  } catch {
    return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })
  }

  const parsed = verifyCodeResponseSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })
  const result = parsed.data
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error })
  if (result.kind !== "session") return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })

  const payload = verifySessionToken(result.token)
  if (!payload) return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })

  const response = NextResponse.json({ ok: true, role: result.role, email: result.email, sub: payload.sub })
  const secure = process.env.NODE_ENV === "production"
  response.cookies.set(SESSION_COOKIE, result.token, { httpOnly: true, path: "/", sameSite: "lax", secure })
  return response
}
