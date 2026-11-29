import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach, vi } from "vitest"

import { DEMO_PASSWORD, USERS } from "./src/mock/constants"
import { nav } from "./src/__tests__/nav-mock"

/**
 * Stands in for this app's own same-origin `/api/auth/login` route (its
 * trimmed `{ok, role}` response shape, not apps/api's raw one, which also
 * carries kind/token), so every existing test that signs in through
 * `signIn()` keeps working without a live backend. One step - the
 * six-digit verification-code step this used to require has been removed.
 * Individual tests override this with `mockImplementationOnce` (or
 * `mockRejectedValueOnce`) to exercise the identity-service-unavailable path.
 */
vi.stubGlobal(
  "fetch",
  vi.fn(async (url: string, init?: RequestInit) => {
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
    if (String(url).endsWith("/auth/login")) {
      const { email, password } = JSON.parse(String(init?.body ?? "{}")) as { email?: string; password?: string }
      const e = String(email ?? "").trim().toLowerCase()
      if (e !== USERS.admin.email || password !== DEMO_PASSWORD) return json({ ok: false, error: "Email or password is incorrect." })
      return json({ ok: true, role: "admin" })
    }
    throw new Error(`unmocked fetch: ${String(url)}`)
  })
)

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

afterEach(() => cleanup())

// jsdom has no matchMedia; tests run at desktop width.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = ((query: string) => ({ matches: true, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia
}
