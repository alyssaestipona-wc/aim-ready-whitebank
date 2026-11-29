import { NextResponse } from "next/server"

import { SESSION_COOKIE } from "@/mock/config"

/** Clears the HttpOnly session cookie - only a server can; client-side `document.cookie =` can't touch it. */
export async function POST() {
  const response = NextResponse.json({ ok: true })
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 })
  return response
}
