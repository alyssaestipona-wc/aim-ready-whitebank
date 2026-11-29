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

function validAdminToken() {
  const iat = Math.floor(Date.now() / 1000)
  return signToken({ sub: "admin", tenantId: "kalinaw", appScope: "admin", role: "admin", email: "admin@kalinawbank.ph", typ: "session", iat, exp: iat + 3600 })
}

function req(path: string, init?: { cookie?: string; method?: string; body?: string; search?: string }) {
  const url = new URL(`http://localhost:3003${path}${init?.search ?? ""}`)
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
    const res = await GET(req("/tenant-config"), ctx(["tenant-config"]))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ ok: false, error: "Your session has ended. Sign in again." })
    expect(fetch).not.toHaveBeenCalled()
  })

  it("401s a tampered/unsigned cookie", async () => {
    const res = await GET(req("/tenant-config", { cookie: "wbl_admin_session=not-a-real-token" }), ctx(["tenant-config"]))
    expect(res.status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
  })

  it("401s an expired token", async () => {
    const iat = Math.floor(Date.now() / 1000) - 7200
    const expired = signToken({ sub: "admin", tenantId: "kalinaw", appScope: "admin", role: "admin", email: "admin@kalinawbank.ph", typ: "session", iat, exp: iat + 3600 })
    const res = await GET(req("/tenant-config", { cookie: `wbl_admin_session=${expired}` }), ctx(["tenant-config"]))
    expect(res.status).toBe(401)
  })

  it("401s a validly-signed non-admin token (wrong appScope)", async () => {
    const iat = Math.floor(Date.now() / 1000)
    const staffToken = signToken({ sub: "u1", tenantId: "kalinaw", appScope: "staff", role: "approver", email: "x@kalinawbank.ph", typ: "session", iat, exp: iat + 3600 })
    const res = await GET(req("/tenant-config", { cookie: `wbl_admin_session=${staffToken}` }), ctx(["tenant-config"]))
    expect(res.status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
  })

  it("forwards a GET with a valid cookie, attaching the real bearer token as Authorization - never from the client", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { killSwitch: false }))
    const token = validAdminToken()
    const res = await GET(req("/tenant-config", { cookie: `wbl_admin_session=${token}` }), ctx(["tenant-config"]))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ killSwitch: false })
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1) as [string, RequestInit]
    expect(url).toContain("/tenant-config")
    expect((init.headers as Record<string, string>)["Authorization"]).toBe(`Bearer ${token}`)
  })

  it("forwards a PATCH's body and method unchanged", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { killSwitch: true }))
    const res = await PATCH(
      req("/tenant-config", { cookie: `wbl_admin_session=${validAdminToken()}`, method: "PATCH", body: JSON.stringify({ killSwitch: true }) }),
      ctx(["tenant-config"]),
    )
    expect(res.status).toBe(200)
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1) as [string, RequestInit]
    expect(url).toContain("/tenant-config")
    expect(init.method).toBe("PATCH")
    expect(JSON.parse(String(init.body))).toEqual({ killSwitch: true })
  })

  it("relays apps/api's own error status and body unchanged", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(400, { ok: false, error: "Invalid patch." }))
    const res = await POST(req("/tenant-config", { cookie: `wbl_admin_session=${validAdminToken()}`, method: "POST", body: "{}" }), ctx(["tenant-config"]))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ ok: false, error: "Invalid patch." })
  })

  it("returns 502 without leaking an exception when apps/api is unreachable", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("ECONNREFUSED"))
    const res = await DELETE(req("/tenant-config", { cookie: `wbl_admin_session=${validAdminToken()}`, method: "DELETE" }), ctx(["tenant-config"]))
    expect(res.status).toBe(502)
  })
})
