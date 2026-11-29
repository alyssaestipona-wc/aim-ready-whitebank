import { NextRequest } from "next/server"
import { describe, expect, it, vi } from "vitest"

import { POST as login } from "@/app/api/auth/login/route"
import { POST as logout } from "@/app/api/auth/logout/route"

function jsonReq(path: string, body: unknown) {
  return new NextRequest(new URL(path, "http://localhost:3003"), {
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
  it("sets the session HttpOnly cookie and returns only {ok, role} - never the raw token", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { ok: true, kind: "session", token: "the-real-secret-token", role: "admin", email: "admin@kalinawbank.ph" }))
    const res = await login(jsonReq("/api/auth/login", { email: "admin@kalinawbank.ph", password: "kalinaw2026" }))

    expect(await res.json()).toEqual({ ok: true, role: "admin" })
    const cookie = setCookieFor(res, "wbl_admin_session")
    expect(cookie).toContain("the-real-secret-token")
    expect(cookie).toMatch(/HttpOnly/i)
  })

  it("passes through a wrong-credentials refusal without setting a cookie", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { ok: false, error: "Email or password is incorrect." }))
    const res = await login(jsonReq("/api/auth/login", { email: "x@example.com", password: "wrong" }))

    expect(await res.json()).toEqual({ ok: false, error: "Email or password is incorrect." })
    expect(setCookieFor(res, "wbl_admin_session")).toBeUndefined()
  })

  it("refuses a non-admin role rather than minting a session for it", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => upstreamJson(200, { ok: true, kind: "session", token: "a-token", role: "approver", email: "x@kalinawbank.ph" }))
    const res = await login(jsonReq("/api/auth/login", { email: "x@kalinawbank.ph", password: "kalinaw2026" }))

    expect((await res.json()).ok).toBe(false)
    expect(setCookieFor(res, "wbl_admin_session")).toBeUndefined()
  })

  it("shows a distinct error, not an exception, when apps/api is unreachable", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    const res = await login(jsonReq("/api/auth/login", { email: "admin@kalinawbank.ph", password: "kalinaw2026" }))
    expect(await res.json()).toEqual({ ok: false, error: "We can't sign you in right now. Try again shortly." })
  })
})

describe("api/auth/logout", () => {
  it("clears the session cookie", async () => {
    const res = await logout()
    const cookie = setCookieFor(res, "wbl_admin_session")
    expect(cookie).toMatch(/Max-Age=0/i)
  })
})
