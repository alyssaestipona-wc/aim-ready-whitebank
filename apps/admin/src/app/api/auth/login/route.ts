import { NextResponse, type NextRequest } from "next/server"
import { loginResponseSchema } from "@aim-ready/contracts"

import { API_BASE_URL } from "@/mock/constants"
import { SESSION_COOKIE } from "@/lib/access"

const SERVICE_UNAVAILABLE_ERROR = "We can't sign you in right now. Try again shortly."

/*
 * Server-side admin sign-in: calls apps/api's real /auth/login and, on
 * success, sets the real session token as an HttpOnly cookie via this
 * response's own Set-Cookie header - only a server can do that (client-side
 * `document.cookie =` structurally cannot set HttpOnly). The client never
 * receives the raw token, only `{ok, role}` (docs/adr/0011). One step, same
 * shape as apps/web's/apps/backoffice's sign-in - the verification-code
 * step this used to require has been removed.
 */
export async function POST(request: NextRequest) {
  const { email, password } = (await request.json()) as { email?: string; password?: string }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, appScope: "admin" }),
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
  if (result.role !== "admin") return NextResponse.json({ ok: false, error: SERVICE_UNAVAILABLE_ERROR })

  const response = NextResponse.json({ ok: true, role: "admin" as const })
  const secure = process.env.NODE_ENV === "production"
  response.cookies.set(SESSION_COOKIE, result.token, { httpOnly: true, path: "/", sameSite: "lax", secure })
  return response
}
