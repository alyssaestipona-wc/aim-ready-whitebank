import { NextResponse, type NextRequest } from "next/server"

import { API_BASE_URL } from "@/mock/constants"
import { SESSION_COOKIE } from "@/lib/access"
import { verifySessionToken } from "@/lib/session-token"

/*
 * Same-origin proxy for every real apps/api call this app's client code
 * makes post-sign-in. The real bearer session token lives only in the
 * HttpOnly `wbl_staff_session` cookie, read here server-side - client JS
 * never sees or attaches it (docs/adr/0011, fixing the whole-app bug scan's
 * "session token stealable via XSS" finding). This route verifies the
 * token, attaches it as `Authorization`, and forwards the request to
 * apps/api unchanged; the client only ever talks to this same-origin path.
 */

async function handle(request: NextRequest, path: string[]): Promise<NextResponse> {
  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (!token || !verifySessionToken(token)) {
    return NextResponse.json({ ok: false, error: "Your session has ended. Sign in again." }, { status: 401 })
  }

  const target = `${API_BASE_URL}/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`
  const contentType = request.headers.get("content-type")
  const init: RequestInit = {
    method: request.method,
    headers: { Authorization: `Bearer ${token}`, ...(contentType ? { "Content-Type": contentType } : {}) },
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    // Binary-safe for both JSON and multipart/form-data bodies alike
    // (uploadDocument()/analyzeBankStatement() now send real files) -
    // `.text()` risked corrupting non-UTF-8 multipart boundaries.
    init.body = await request.arrayBuffer()
  }

  let upstream: Response
  try {
    upstream = await fetch(target, init)
  } catch {
    return NextResponse.json({ ok: false, error: "We can't reach the server right now. Try again shortly." }, { status: 502 })
  }

  // Binary-safe on the way back too - a downloaded document (application/pdf) must not round-trip through text decoding.
  const body = await upstream.arrayBuffer()
  const disposition = upstream.headers.get("content-disposition")
  return new NextResponse(body, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      ...(disposition ? { "Content-Disposition": disposition } : {}),
    },
  })
}

type RouteContext = { params: Promise<{ path: string[] }> }

export async function GET(request: NextRequest, { params }: RouteContext) {
  return handle(request, (await params).path)
}
export async function POST(request: NextRequest, { params }: RouteContext) {
  return handle(request, (await params).path)
}
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  return handle(request, (await params).path)
}
export async function PUT(request: NextRequest, { params }: RouteContext) {
  return handle(request, (await params).path)
}
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  return handle(request, (await params).path)
}
