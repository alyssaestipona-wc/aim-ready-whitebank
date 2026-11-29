import { NextResponse, type NextRequest } from "next/server"
import { loginResponseSchema } from "@aim-ready/contracts"

import { API_BASE_URL, SESSION_COOKIE } from "@/mock/config"

/*
 * Server-side sign-in: calls apps/api's real /auth/login and, on success,
 * sets the real session token as an HttpOnly cookie via this response's own
 * Set-Cookie header - only a server can do that, which is the whole point
 * (client-side `document.cookie =` structurally cannot set HttpOnly). The
 * client never receives the raw token, only `{ok, email}`.
 */
export async function POST(request: NextRequest) {
  const { email, password } = (await request.json()) as { email?: string; password?: string }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, appScope: "borrower" }),
    })
    if (!res.ok) return NextResponse.json({ ok: false, error: "We can't sign you in right now. Try again shortly." })
    body = await res.json()
  } catch {
    return NextResponse.json({ ok: false, error: "We can't sign you in right now. Try again shortly." })
  }

  const parsed = loginResponseSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "We can't sign you in right now. Try again shortly." })
  }
  const result = parsed.data
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error })
  }
  // Borrowers get a session in one step (no code-required branch): api-auth spec.
  if (result.kind !== "session") {
    return NextResponse.json({ ok: false, error: "We can't sign you in right now. Try again shortly." })
  }

  const response = NextResponse.json({ ok: true, email: result.email })
  const secure = process.env.NODE_ENV === "production"
  response.cookies.set(SESSION_COOKIE, result.token, { httpOnly: true, path: "/", sameSite: "lax", secure })
  return response
}
