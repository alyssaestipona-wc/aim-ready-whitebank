import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import DecisioningControlsPage from "@/app/(console)/decisioning-controls/page"

import { renderWithToasts, setup } from "./helpers"

const BASE = {
  killSwitch: false,
  bureauDown: false,
  coreBankingDown: false,
  approverAmountLimit: 100_000_000,
  approverGrades: ["A", "B", "C"],
}

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

describe("decisioning controls", () => {
  it("shows a distinct error when the token is missing", async () => {
    setup(null, "/decisioning-controls")
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })

  it("shows the current kill switch and bureau-down state", async () => {
    setup("admin", "/decisioning-controls")
    mockFetchOnce(200, BASE)
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getByText(/Off — automation runs normally/)).toBeInTheDocument())
    expect(screen.getByText(/the credit bureau is treated as available/)).toBeInTheDocument()
  })

  it("asks for confirmation before toggling the kill switch on", async () => {
    setup("admin", "/decisioning-controls")
    mockFetchOnce(200, BASE)
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Turn on" })[0]).toBeInTheDocument())

    await userEvent.click(screen.getAllByRole("button", { name: "Turn on" })[0]!)
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText(/Turn on the kill switch\?/)).toBeInTheDocument()

    // Clicking the trigger does not toggle by itself - no fetch happens until confirmed.
    expect(screen.getByText(/Off — automation runs normally/)).toBeInTheDocument()
  })

  it("toggles the kill switch on once confirmed, and reflects the updated state", async () => {
    setup("admin", "/decisioning-controls")
    mockFetchOnce(200, BASE)
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Turn on" })[0]).toBeInTheDocument())
    await userEvent.click(screen.getAllByRole("button", { name: "Turn on" })[0]!)
    const dialog = await screen.findByRole("dialog")

    mockFetchOnce(200, { ...BASE, killSwitch: true })
    await userEvent.click(within(dialog).getByRole("button", { name: "Turn on" }))
    await waitFor(() => expect(screen.getByText(/every new application is routed to manual review\./)).toBeInTheDocument())
  })

  it("toggles the bureau-down flag independently, once confirmed", async () => {
    setup("admin", "/decisioning-controls")
    mockFetchOnce(200, BASE)
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Turn on" })).toHaveLength(3))
    await userEvent.click(screen.getAllByRole("button", { name: "Turn on" })[1]!)
    const dialog = await screen.findByRole("dialog")

    mockFetchOnce(200, { ...BASE, bureauDown: true })
    await userEvent.click(within(dialog).getByRole("button", { name: "Turn on" }))
    await waitFor(() => expect(screen.getByText(/routed to manual review as a bureau outage/)).toBeInTheDocument())
  })

  it("shows the current core-banking simulated-failure state", async () => {
    setup("admin", "/decisioning-controls")
    mockFetchOnce(200, BASE)
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getByText(/Off — core banking is treated as available/)).toBeInTheDocument())
  })

  it("toggles the core-banking simulated-failure flag independently, once confirmed", async () => {
    setup("admin", "/decisioning-controls")
    mockFetchOnce(200, BASE)
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Turn on" })).toHaveLength(3))
    await userEvent.click(screen.getAllByRole("button", { name: "Turn on" })[2]!)
    const dialog = await screen.findByRole("dialog")

    mockFetchOnce(200, { ...BASE, coreBankingDown: true })
    await userEvent.click(within(dialog).getByRole("button", { name: "Turn on" }))
    await waitFor(() =>
      expect(screen.getByText(/every booking check fails with a simulated core-banking outage/)).toBeInTheDocument(),
    )
  })

  it("leaves the flag unchanged when the toggle is cancelled", async () => {
    setup("admin", "/decisioning-controls")
    mockFetchOnce(200, BASE)
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Turn on" })[0]).toBeInTheDocument())
    await userEvent.click(screen.getAllByRole("button", { name: "Turn on" })[0]!)
    const dialog = await screen.findByRole("dialog")

    const callsBefore = vi.mocked(fetch).mock.calls.length
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(vi.mocked(fetch).mock.calls.length).toBe(callsBefore)
    expect(screen.getByText(/Off — automation runs normally/)).toBeInTheDocument()
  })

  it("shows the current delegated-authority limit and grades", async () => {
    setup("admin", "/decisioning-controls")
    mockFetchOnce(200, BASE)
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getByText(/An approver may decide up to ₱1,000,000/)).toBeInTheDocument())
    expect(screen.getByText(/grades A–B–C/)).toBeInTheDocument()
  })

  it("saves a new delegated-authority limit and grades once confirmed", async () => {
    setup("admin", "/decisioning-controls")
    mockFetchOnce(200, BASE)
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getByLabelText("Amount limit")).toBeInTheDocument())

    await userEvent.clear(screen.getByLabelText("Amount limit"))
    await userEvent.type(screen.getByLabelText("Amount limit"), "2,000,000")
    await userEvent.click(screen.getByLabelText("D"))
    await userEvent.click(screen.getByRole("button", { name: "Save" }))
    const dialog = await screen.findByRole("dialog")

    mockFetchOnce(200, { ...BASE, approverAmountLimit: 200_000_000, approverGrades: ["A", "B", "C", "D"] })
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }))
    await waitFor(() => expect(screen.getByText(/An approver may decide up to ₱2,000,000/)).toBeInTheDocument())
    expect(screen.getByText(/grades A–B–C–D/)).toBeInTheDocument()

    const [, init] = vi.mocked(fetch).mock.calls.at(-1) as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({ approverAmountLimit: 200_000_000, approverGrades: ["A", "B", "C", "D"] })
  })

  it("refuses to save with no grades selected, without a network call", async () => {
    setup("admin", "/decisioning-controls")
    mockFetchOnce(200, BASE)
    renderWithToasts(<DecisioningControlsPage />)
    await waitFor(() => expect(screen.getByLabelText("A")).toBeInTheDocument())

    for (const g of ["A", "B", "C"]) await userEvent.click(screen.getByLabelText(g))
    await userEvent.click(screen.getByRole("button", { name: "Save" }))
    const dialog = await screen.findByRole("dialog")

    const callsBefore = vi.mocked(fetch).mock.calls.length
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }))
    expect(await within(dialog).findByText("Choose at least one grade.")).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.length).toBe(callsBefore)
  })
})
