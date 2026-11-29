import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import SignInPage from "@/app/sign-in/page"
import { getSessionRole, getState, USERS, type RoleKey } from "@/mock"

import { setup } from "./helpers"
import { nav } from "./nav-mock"

async function credentials(email: string, password: string) {
  await userEvent.type(screen.getByLabelText("Email"), email)
  await userEvent.type(screen.getByLabelText("Password"), password)
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }))
}

describe("staff sign-in", () => {
  it("shows no demo accounts", () => {
    setup(null, "/sign-in")
    render(<SignInPage />)
    expect(screen.queryByText(/approver@kalinawbank\.ph/)).not.toBeInTheDocument()
  })

  it("rejects a wrong password with a red inline error", async () => {
    setup(null, "/sign-in")
    render(<SignInPage />)
    await credentials("approver@kalinawbank.ph", "wrong")
    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Email or password is incorrect.")
    expect(alert).toHaveClass("text-danger")
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true")
  })

  const LANDINGS: Array<[RoleKey, string]> = [
    ["branch", "/live-applications"], ["officer", "/live-applications"], ["approver", "/live-approvals"], ["ops", "/live-booking"], ["opssup", "/live-booking"], ["risk", "/reports/decisioning"], ["compliance", "/compliance/audit"],
  ]
  it.each(LANDINGS)("%s lands on %s and the sign-in is audited", async (role, path) => {
    setup(null, "/sign-in")
    render(<SignInPage />)
    await credentials(USERS[role].email, "kalinaw2026")
    expect(getSessionRole()).toBe(role)
    expect(nav.hard).toHaveBeenCalledWith(path)
    expect(getState().audit[0]).toMatchObject({ who: USERS[role].name, what: "Signed in (SSO)" })
  })

  it("refuses the tenant administrator's email, pointing at the admin console", async () => {
    setup(null, "/sign-in")
    render(<SignInPage />)
    await credentials(USERS.admin.email, "kalinaw2026")
    expect(screen.getByRole("alert")).toHaveTextContent("Tenant administrators sign in at the separate admin console.")
    expect(getSessionRole()).toBeNull()
  })

  it("shows a distinct error, not the generic one, when the identity service is unreachable", async () => {
    setup(null, "/sign-in")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network error"))
    render(<SignInPage />)
    await credentials("approver@kalinawbank.ph", "kalinaw2026")
    expect(screen.getByRole("alert")).toHaveTextContent("We can't sign you in right now. Try again shortly.")
  })
})
