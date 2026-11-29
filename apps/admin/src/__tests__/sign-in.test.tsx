import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import SignInPage from "@/app/sign-in/page"
import { getSessionRole, getState, USERS } from "@/mock"

import { setup } from "./helpers"
import { nav } from "./nav-mock"

async function credentials(email: string, password: string) {
  await userEvent.type(screen.getByLabelText("Email"), email)
  await userEvent.type(screen.getByLabelText("Password"), password)
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }))
}

describe("admin sign-in", () => {
  it("rejects a wrong password with a red inline error", async () => {
    setup(null, "/sign-in")
    render(<SignInPage />)
    await credentials("admin@kalinawbank.ph", "wrong")
    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Email or password is incorrect.")
    expect(alert).toHaveClass("text-danger")
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true")
  })

  it("refuses a staff email with the same generic message", async () => {
    setup(null, "/sign-in")
    render(<SignInPage />)
    await credentials("creditrisk@kalinawbank.ph", "kalinaw2026")
    expect(screen.getByRole("alert")).toHaveTextContent("Email or password is incorrect.")
  })

  it("refuses a borrower email with the same generic message", async () => {
    setup(null, "/sign-in")
    render(<SignInPage />)
    await credentials("juan.delacruz@example.com", "kalinaw2026")
    expect(screen.getByRole("alert")).toHaveTextContent("Email or password is incorrect.")
  })

  it("lands on Products and the sign-in is audited, with no real session token ever reaching this tab's own document.cookie", async () => {
    setup(null, "/sign-in")
    render(<SignInPage />)
    await credentials(USERS.admin.email, "kalinaw2026")
    expect(getSessionRole()).toBe("admin")
    expect(nav.hard).toHaveBeenCalledWith("/config/products")
    expect(getState().audit[0]).toMatchObject({ who: USERS.admin.name, what: "Signed in (SSO)" })
    // The real bearer session token is set server-side as an HttpOnly cookie
    // by api/auth/login (see api-auth-routes.test.ts) - this client code
    // only ever sees {ok, role}, so document.cookie here should carry
    // nothing resembling a signed JWT (no `.`-delimited three-part token).
    expect(document.cookie).not.toMatch(/wbl_admin_session=[^;]*\.[^;]*\./)
  })

  it("shows a distinct error, not the generic one, when the identity service is unreachable", async () => {
    setup(null, "/sign-in")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network error"))
    render(<SignInPage />)
    await credentials(USERS.admin.email, "kalinaw2026")
    expect(screen.getByRole("alert")).toHaveTextContent("We can't sign you in right now. Try again shortly.")
  })
})
