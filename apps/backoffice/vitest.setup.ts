import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach, vi } from "vitest"

import { DEMO_PASSWORD, USERS } from "./src/mock/constants"
import type { RoleKey } from "./src/mock/types"
import { nav } from "./src/__tests__/nav-mock"

/**
 * Stands in for this app's own same-origin `/api/auth/login` route (its
 * trimmed `{ok, role, email, sub}` response shape, not apps/api's raw one),
 * so every existing test that signs in through `signIn()` keeps working
 * without a live backend. One step - the six-digit verification-code step
 * this used to require has been removed. Individual tests override this
 * with `mockImplementationOnce` (or `mockRejectedValueOnce`) to exercise the
 * identity-service-unavailable path.
 */
async function baseFetchMock(url: string | URL | Request, init?: RequestInit) {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  if (String(url).endsWith("/auth/login")) {
    const { email, password } = JSON.parse(String(init?.body ?? "{}")) as { email?: string; password?: string }
    const e = String(email ?? "").trim().toLowerCase()
    if (e === USERS.admin.email) return json({ ok: false, error: "Tenant administrators sign in at the separate admin console." })
    const role = (Object.keys(USERS) as RoleKey[]).find((k) => USERS[k].email === e)
    if (!role || role === "admin" || password !== DEMO_PASSWORD) return json({ ok: false, error: "Email or password is incorrect." })
    return json({ ok: true, role, email: USERS[role].email, sub: role })
  }
  throw new Error(`unmocked fetch: ${String(url)}`)
}

vi.stubGlobal("fetch", vi.fn(baseFetchMock))

vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.searchParams,
  useParams: () => nav.params,
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))

vi.mock("@/lib/navigation", () => ({ navigateHard: (path: string) => nav.hard(path) }))

// Resets fetch back to the base auth-stub implementation after every test,
// purging any `mockImplementationOnce`/`mockRejectedValueOnce` responses a
// test queued but never consumed (e.g. a component that fetches fewer times
// than a test expected) - without this, a leftover queued response silently
// answers the NEXT test's first fetch call instead of its own freshly-queued
// one, an order-dependent flake that only manifests depending on async
// scheduling (observed intermittently in CI, not reproducible locally).
afterEach(() => {
  cleanup()
  vi.mocked(fetch).mockReset()
  vi.mocked(fetch).mockImplementation(baseFetchMock)
})

// jsdom has no matchMedia; tests run at desktop width.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = ((query: string) => ({ matches: true, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia
}
