import { NextResponse, type NextRequest } from "next/server"

import { API_BASE_URL } from "@/mock/config"

/*
 * INT-1's calculator is public/unauthenticated by design (apps/api's
 * `/calculator/estimate` is `@Public()`) - unlike every other real call this
 * app makes, it must NOT require the HttpOnly session cookie `api/proxy`
 * gates on. A dedicated, no-auth same-origin route keeps that distinction
 * explicit rather than silently requiring sign-in through the shared proxy.
 */
export async function POST(request: NextRequest) {
  const body = await request.text()
  let upstream: Response
  try {
    upstream = await fetch(`${API_BASE_URL}/calculator/estimate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    })
  } catch {
    return NextResponse.json({ ok: false, error: "We can't reach the server right now. Try again shortly." }, { status: 502 })
  }
  const text = await upstream.text()
  return new NextResponse(text, { status: upstream.status, headers: { "Content-Type": upstream.headers.get("content-type") ?? "application/json" } })
}
