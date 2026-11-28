import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import SignUpPage from "@/app/sign-up/page"
import { nav } from "@/test/nav"
import { renderPage, resetAll } from "@/test/utils"

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

describe("sign-up", () => {
  beforeEach(() => resetAll())

  it("creates an account and lands on the real applications screen", async () => {
    renderPage(<SignUpPage />, "/sign-up")
    await userEvent.type(screen.getByLabelText("Full name"), "New Borrower")
    await userEvent.type(screen.getByLabelText("Email"), "new.borrower@email.com")
    await userEvent.type(screen.getByLabelText("Password"), "a-real-password")
    await userEvent.type(screen.getByLabelText("Age"), "30")

    mockFetchOnce(200, { ok: true, kind: "session", token: "a-real-token", role: "borrower", email: "new.borrower@email.com" })
    await userEvent.click(screen.getByRole("button", { name: "Create account" }))

    await waitFor(() => expect(nav.hard).toHaveBeenCalledWith("/my-applications"))
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1) as [string, RequestInit]
    expect(url).toContain("/auth/register")
    expect(JSON.parse(String(init.body))).toMatchObject({
      email: "new.borrower@email.com",
      name: "New Borrower",
      age: 30,
    })
  })

  it("shows the server's refusal inline, e.g. a duplicate email", async () => {
    renderPage(<SignUpPage />, "/sign-up")
    await userEvent.type(screen.getByLabelText("Full name"), "New Borrower")
    await userEvent.type(screen.getByLabelText("Email"), "taken@email.com")
    await userEvent.type(screen.getByLabelText("Password"), "a-real-password")
    await userEvent.type(screen.getByLabelText("Age"), "30")

    mockFetchOnce(200, { ok: false, error: "That email can't be used. Try a different one." })
    await userEvent.click(screen.getByRole("button", { name: "Create account" }))

    expect(await screen.findByText("That email can't be used. Try a different one.")).toBeInTheDocument()
    expect(nav.hard).not.toHaveBeenCalled()
  })

  it("validates required fields before submitting", async () => {
    renderPage(<SignUpPage />, "/sign-up")
    const callsBefore = vi.mocked(fetch).mock.calls.length
    await userEvent.click(screen.getByRole("button", { name: "Create account" }))
    expect(await screen.findByText("Enter your full name.")).toBeInTheDocument()
    expect(screen.getByText("Enter a valid email.")).toBeInTheDocument()
    expect(screen.getByText("Use at least 8 characters.")).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.length).toBe(callsBefore)
  })

  it("shows a distinct error when the identity service is unreachable", async () => {
    renderPage(<SignUpPage />, "/sign-up")
    await userEvent.type(screen.getByLabelText("Full name"), "New Borrower")
    await userEvent.type(screen.getByLabelText("Email"), "new.borrower@email.com")
    await userEvent.type(screen.getByLabelText("Password"), "a-real-password")
    await userEvent.type(screen.getByLabelText("Age"), "30")

    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    await userEvent.click(screen.getByRole("button", { name: "Create account" }))

    expect(await screen.findByText("We can't create your account right now. Try again shortly.")).toBeInTheDocument()
  })
})
