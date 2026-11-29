import { NextResponse, type NextRequest } from "next/server"
import { registerResponseSchema } from "@aim-ready/contracts"

import { API_BASE_URL, SESSION_COOKIE } from "@/mock/config"

/*
 * Server-side registration: calls apps/api's real /auth/register and, on
 * success, sets the real session token as an HttpOnly cookie via this
 * response's own Set-Cookie header. The client never receives the raw
 * token, only `{ok, email}` - same pattern as `api/auth/login`.
 */
export async function POST(request: NextRequest) {
  const input = (await request.json()) as { email?: string; password?: string; name?: string; age?: number }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    })
    if (!res.ok) return NextResponse.json({ ok: false, error: "We can't create your account right now. Try again shortly." })
    body = await res.json()
  } catch {
    return NextResponse.json({ ok: false, error: "We can't create your account right now. Try again shortly." })
  }

  const parsed = registerResponseSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ ok: false, error: "We can't create your account right now. Try again shortly." })
  if (!parsed.data.ok) return NextResponse.json({ ok: false, error: parsed.data.error })

  const response = NextResponse.json({ ok: true, email: parsed.data.email })
  const secure = process.env.NODE_ENV === "production"
  response.cookies.set(SESSION_COOKIE, parsed.data.token, { httpOnly: true, path: "/", sameSite: "lax", secure })
  return response
}
