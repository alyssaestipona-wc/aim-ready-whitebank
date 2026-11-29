import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import NewLiveApplicationPage from "@/app/(console)/live-applications/new/page"

import { nav } from "./nav-mock"
import { renderWithToasts, setup } from "./helpers"

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

async function fillValidForm() {
  await userEvent.type(screen.getByLabelText("Email"), "walkin@email.com")
  await userEvent.type(screen.getByLabelText("Full name"), "Walk-in Customer")
  await userEvent.type(screen.getByLabelText("Age"), "30")
  await userEvent.type(screen.getByLabelText("Purpose"), "Home improvement")
  await userEvent.type(screen.getByLabelText("Amount"), "150000")
  await userEvent.type(screen.getByLabelText("Declared monthly income"), "68000")
  await userEvent.click(screen.getByLabelText("Credit bureau check"))
  await userEvent.click(screen.getByLabelText("Data processing (Data Privacy Act)"))
  await userEvent.click(screen.getByLabelText("Terms and conditions v3.2"))
}

describe("new branch application", () => {
  it("submits through the real branch-assisted endpoint and navigates to the new application", async () => {
    setup("officer", "/live-applications/new")
    renderWithToasts(<NewLiveApplicationPage />)
    await fillValidForm()

    mockFetchOnce(200, { ok: true, applicationId: "app-9", decision: { outcome: "refer" } })
    await userEvent.click(screen.getByRole("button", { name: "Submit application" }))

    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith("/live-applications/app-9"))
    const [, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit]
    const body = JSON.parse(init.body as string)
    expect(body).toMatchObject({
      customerEmail: "walkin@email.com",
      customerName: "Walk-in Customer",
      customerAge: 30,
      product: "PL",
      amount: 15_000_000,
      income: 6_800_000,
      consentCredit: true,
      consentData: true,
      consentTerms: true,
    })
  })

  it("refuses to submit with a missing consent, without a network call", async () => {
    setup("officer", "/live-applications/new")
    renderWithToasts(<NewLiveApplicationPage />)
    await userEvent.type(screen.getByLabelText("Email"), "walkin@email.com")
    await userEvent.type(screen.getByLabelText("Full name"), "Walk-in Customer")
    await userEvent.type(screen.getByLabelText("Age"), "30")
    await userEvent.type(screen.getByLabelText("Purpose"), "Home improvement")
    await userEvent.type(screen.getByLabelText("Amount"), "150000")
    await userEvent.type(screen.getByLabelText("Declared monthly income"), "68000")

    const callsBefore = vi.mocked(fetch).mock.calls.length
    await userEvent.click(screen.getByRole("button", { name: "Submit application" }))
    expect(screen.getByText("All three consents are required to proceed.")).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.length).toBe(callsBefore)
  })

  it("shows the server's refusal inline", async () => {
    setup("officer", "/live-applications/new")
    renderWithToasts(<NewLiveApplicationPage />)
    await fillValidForm()

    mockFetchOnce(200, { ok: false, error: "Enter an amount between ₱20,000 and ₱500,000." })
    await userEvent.click(screen.getByRole("button", { name: "Submit application" }))
    await waitFor(() => expect(screen.getByText("Enter an amount between ₱20,000 and ₱500,000.")).toBeInTheDocument())
  })
})
