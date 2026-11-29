// @vitest-environment node
import { createHmac } from "node:crypto"

import { NextRequest } from "next/server"
import { describe, expect, it, vi } from "vitest"

import { DELETE, GET, PATCH, POST } from "@/app/api/proxy/[...path]/route"

/** Mirrors apps/api's TokenService signing scheme, test-only (same as src/__tests__/proxy.test.ts). */
function signToken(payload: Record<string, unknown>): string {
  const secret = process.env.AUTH_JWT_SECRET ?? "dev-only-insecure-secret-change-me"
  const base64url = (s: string) => Buffer.from(s, "utf8").toString("base64url")
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))
  const body = base64url(JSON.stringify(payload))
  const signature = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url")
  return `${header}.${body}.${signature}`
}

function validStaffToken() {
  const iat = Math.floor(Date.now() / 1000)
  return signToken({ sub: "u-approver-1", tenantId: "kalinaw", appScope: "staff", role: "approver", email: "approver@kalinawbank.ph", typ: "session", iat, exp: iat + 3600 })
}

function req(path: string, init?: { cookie?: string; method?: string; body?: string; search?: string }) {
  const url = new URL(`http://localhost:3001${path}${init?.search ?? ""}`)
  return new NextRequest(url, {
    method: init?.method ?? "GET",
    headers: { ...(init?.cookie ? { cookie: init.cookie } : {}), ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    body: init?.body,
  })
}

function ctx(path: string[]) {
  return { params: Promise.resolve({ path }) }
}

function upstreamJson(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
}

describe("api/proxy/[...path]", () => {
  it("401s a request with no session cookie, never reaching apps/api", async () => {
    const res = await GET(req("/applications/mine"), ctx(["applications", "mine"]))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ ok: false, error: "Your session has ended. Sign in again." })
    expect(fetch).not.toHaveBeenCalled()
  })

  it("401s a tampered/unsigned cookie", async () => {
    const res = await GET(req("/applications/mine", { cookie: "wbl_staff_session=not-a-real-token" }), ctx(["applications", "mine"]))
    expect(res.status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
  })

  it("401s an expired token", async () => {
    const iat = Math.floor(Date.now() / 1000) - 7200
    const expired = signToken({ sub: "u-approver-1", tenantId: "kalinaw", appScope: "staff", role: "approver", email: "approver@kalinawbank.ph", typ: "session", iat, exp: iat + 3600 })
    const res = await GET(req("/applications/mine", { cookie: `wbl_staff_session=${expired}` }), ctx(["applications", "mine"]))
    expect(res.status).toBe(401)
  })

  it("401s a borrower-scoped token - this proxy is staff-only", async () => {
    const iat = Math.floor(Date.now() / 1000)
    const borrowerToken = signToken({ sub: "juan", tenantId: "kalinaw", appScope: "borrower", role: "borrower", email: "juan.delacruz@email.com", typ: "session", iat, exp: iat + 3600 })
    const res = await GET(req("/applications/mine", { cookie: `wbl_staff_session=${borrowerToken}` }), ctx(["applications", "mine"]))
    expect(res.status).toBe(401)
  })

  it("forwards a GET with a valid cookie, attaching the real bearer token as Authorization - never from the client", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, [{ id: "app-1" }]))
    const token = validStaffToken()
    const res = await GET(req("/applications/mine", { cookie: `wbl_staff_session=${token}` }), ctx(["applications", "mine"]))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ id: "app-1" }])
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1) as [string, RequestInit]
    expect(url).toContain("/applications/mine")
    expect((init.headers as Record<string, string>)["Authorization"]).toBe(`Bearer ${token}`)
  })

  it("forwards a PATCH's body and method unchanged", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { ok: true }))
    const res = await PATCH(
      req("/applications/app-1/decide", { cookie: `wbl_staff_session=${validStaffToken()}`, method: "PATCH", body: JSON.stringify({ decision: "approve" }) }),
      ctx(["applications", "app-1", "decide"]),
    )
    expect(res.status).toBe(200)
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1) as [string, RequestInit]
    expect(url).toContain("/applications/app-1/decide")
    expect(init.method).toBe("PATCH")
    // The body now travels as a real ArrayBuffer (binary-safe for multipart uploads too), not a string.
    expect(JSON.parse(Buffer.from(init.body as ArrayBuffer).toString("utf8"))).toEqual({ decision: "approve" })
  })

  it("relays apps/api's own error status and body unchanged", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(400, { ok: false, error: "Above your delegated authority." }))
    const res = await POST(req("/applications", { cookie: `wbl_staff_session=${validStaffToken()}`, method: "POST", body: "{}" }), ctx(["applications"]))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ ok: false, error: "Above your delegated authority." })
  })

  it("returns 502 without leaking an exception when apps/api is unreachable", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("ECONNREFUSED"))
    const res = await DELETE(req("/applications/app-1", { cookie: `wbl_staff_session=${validStaffToken()}`, method: "DELETE" }), ctx(["applications", "app-1"]))
    expect(res.status).toBe(502)
  })
})
