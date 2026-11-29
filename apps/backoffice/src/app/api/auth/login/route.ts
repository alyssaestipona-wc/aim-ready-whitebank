import { NextResponse, type NextRequest } from "next/server"
import { loginResponseSchema } from "@aim-ready/contracts"

import { API_BASE_URL } from "@/mock/constants"
import { SESSION_COOKIE } from "@/lib/access"
import { verifySessionToken } from "@/lib/session-token"

const SERVICE_UNAVAILABLE_ERROR = "We can't sign you in right now. Try again shortly."

/*
 * Server-side staff sign-in: calls apps/api's real /auth/login and, on
 * success, sets the real session token as an HttpOnly cookie via this
 * response's own Set-Cookie header - only a server can do that (client-side
 * `document.cookie =` structurally cannot set HttpOnly). The client never
 * receives the raw token, only the non-secret identity fields (`role`,
 * `email`, `sub`) it needs for its own UI (docs/adr/0011). One step, same
 * shape as apps/web's borrower sign-in - the staff/admin verification-code
 * step this used to require has been removed.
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
  if (result.kind !== "session") return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })

  const payload = verifySessionToken(result.token)
  if (!payload) return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })

  const response = NextResponse.json({ ok: true, role: result.role, email: result.email, sub: payload.sub })
  const secure = process.env.NODE_ENV === "production"
  response.cookies.set(SESSION_COOKIE, result.token, { httpOnly: true, path: "/", sameSite: "lax", secure })
  return response
}
