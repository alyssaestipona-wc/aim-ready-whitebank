// @vitest-environment node
import { createHmac } from "node:crypto"

import { NextRequest } from "next/server"
import { describe, expect, it, vi } from "vitest"

import { POST as login } from "@/app/api/auth/login/route"
import { POST as verifyCode } from "@/app/api/auth/verify-code/route"
import { POST as logout } from "@/app/api/auth/logout/route"

/** Mirrors apps/api's TokenService signing scheme, test-only (same as src/__tests__/proxy.test.ts). */
function signToken(payload: Record<string, unknown>, secret = process.env.AUTH_JWT_SECRET ?? "dev-only-insecure-secret-change-me"): string {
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

function jsonReq(path: string, body: unknown) {
  return new NextRequest(new URL(path, "http://localhost:3001"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

function upstreamJson(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
}

function setCookieFor(res: Response, name: string): string | undefined {
  const all: string[] = res.headers.getSetCookie?.() ?? []
  return all.find((c) => c.startsWith(`${name}=`))
}

describe("api/auth/login", () => {
  it("relays the pending-login token (an opaque id, not a bearer capability) and never sets a cookie", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { ok: true, kind: "code-required", pendingToken: "pending-abc" }))
    const res = await login(jsonReq("/api/auth/login", { email: "approver@kalinawbank.ph", password: "kalinaw2026" }))

    expect(await res.json()).toEqual({ ok: true, pendingToken: "pending-abc" })
    expect(setCookieFor(res, "wbl_staff_session")).toBeUndefined()
  })

  it("passes through a wrong-credentials refusal", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { ok: false, error: "Email or password is incorrect." }))
    const res = await login(jsonReq("/api/auth/login", { email: "x@example.com", password: "wrong" }))
    expect(await res.json()).toEqual({ ok: false, error: "Email or password is incorrect." })
  })

  it("shows a distinct error, not an exception, when apps/api is unreachable", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    const res = await login(jsonReq("/api/auth/login", { email: "x@example.com", password: "y" }))
    expect(await res.json()).toEqual({ ok: false, error: "We can't sign you in right now. Try again shortly." })
  })
})

describe("api/auth/verify-code", () => {
  it("sets the session as an HttpOnly cookie and returns only the non-secret identity fields - never the raw token", async () => {
    const token = validStaffToken()
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { ok: true, kind: "session", token, role: "approver", email: "approver@kalinawbank.ph" }))
    const res = await verifyCode(jsonReq("/api/auth/verify-code", { pendingToken: "pending-abc", code: "123456" }))

    expect(await res.json()).toEqual({ ok: true, role: "approver", email: "approver@kalinawbank.ph", sub: "u-approver-1" })
    const cookie = setCookieFor(res, "wbl_staff_session")
    expect(cookie).toContain(token)
    expect(cookie).toMatch(/HttpOnly/i)
  })

  it("passes through an incorrect-code refusal without setting a cookie", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { ok: false, error: "That code is incorrect. Try again." }))
    const res = await verifyCode(jsonReq("/api/auth/verify-code", { pendingToken: "pending-abc", code: "000000" }))

    expect(await res.json()).toEqual({ ok: false, error: "That code is incorrect. Try again." })
    expect(setCookieFor(res, "wbl_staff_session")).toBeUndefined()
  })

  it("refuses rather than trust a token that fails server-side verification", async () => {
    const badToken = signToken({ sub: "u1", tenantId: "kalinaw", appScope: "staff", role: "approver", email: "approver@kalinawbank.ph", typ: "session", iat: 0, exp: 0 }, "a-different-secret")
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { ok: true, kind: "session", token: badToken, role: "approver", email: "approver@kalinawbank.ph" }))
    const res = await verifyCode(jsonReq("/api/auth/verify-code", { pendingToken: "pending-abc", code: "123456" }))

    expect(await res.json()).toEqual({ ok: false, error: "We can't sign you in right now. Try again shortly." })
    expect(setCookieFor(res, "wbl_staff_session")).toBeUndefined()
  })

  it("shows a distinct error, not an exception, when apps/api is unreachable", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    const res = await verifyCode(jsonReq("/api/auth/verify-code", { pendingToken: "pending-abc", code: "123456" }))
    expect(await res.json()).toEqual({ ok: false, error: "We can't sign you in right now. Try again shortly." })
  })
})

describe("api/auth/logout", () => {
  it("clears the session cookie", async () => {
    const res = await logout()
    const cookie = setCookieFor(res, "wbl_staff_session")
    expect(cookie).toMatch(/Max-Age=0/i)
  })
})
