import { NextResponse } from "next/server"

import { SESSION_COOKIE } from "@/lib/access"

/** Clears the HttpOnly session cookie - only a server can; client-side `document.cookie =` can't touch it. The non-secret identity cookie is cleared client-side by the caller (see `signOut()`/`clearIdentity()`). */
export async function POST() {
  const response = NextResponse.json({ ok: true })
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 })
  return response
}
