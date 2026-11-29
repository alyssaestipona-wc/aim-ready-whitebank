import { screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import LiveSlaPage from "@/app/(console)/live-sla/page"

import { renderWithToasts, setup } from "./helpers"

const BASE = {
  applicantName: "Juan Dela Cruz",
  productCode: "PL",
  amount: 15_000_000,
  tenor: 24,
  outcome: "refer",
  grade: "A",
  assigneeId: null,
  referralReason: "",
}

const BREACHED = { ...BASE, id: "app-breached", stage: "Review", slaHoursLeft: -3 }
const DUE_SOON = { ...BASE, id: "app-due-soon", stage: "Approval", slaHoursLeft: 1 }
const ON_TRACK = { ...BASE, id: "app-on-track", stage: "Offer", slaHoursLeft: 20 }
const DECLINED = { ...BASE, id: "app-declined", stage: "Declined", slaHoursLeft: null }

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

describe("real SLA watch", () => {
  it("renders every open application soonest-due first, excluding closed stages", async () => {
    setup("officer", "/live-sla")
    mockFetchOnce(200, [ON_TRACK, DECLINED, BREACHED, DUE_SOON])
    renderWithToasts(<LiveSlaPage />)
    await waitFor(() => expect(screen.getByText("app-breached")).toBeInTheDocument())
    expect(screen.queryByText("app-declined")).not.toBeInTheDocument()
    const rows = screen.getAllByText(/^app-/).map((el) => el.textContent)
    expect(rows).toEqual(["app-breached", "app-due-soon", "app-on-track"])
  })

  it("shows real breached/due-soon/on-track KPI counts", async () => {
    setup("officer", "/live-sla")
    mockFetchOnce(200, [ON_TRACK, DECLINED, BREACHED, DUE_SOON])
    renderWithToasts(<LiveSlaPage />)
    await waitFor(() => expect(screen.getByText("app-breached")).toBeInTheDocument())
    expect(screen.getByText("Breached").closest("div")).toHaveTextContent("1")
    expect(screen.getByText("Due within 2 hours").closest("div")).toHaveTextContent("1")
    expect(screen.getByText("On track").closest("div")).toHaveTextContent("1")
  })

  it("shows a distinct error when the list endpoint fails", async () => {
    setup("officer", "/live-sla")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderWithToasts(<LiveSlaPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })

  it("shows an empty state when there are no open cases", async () => {
    setup("officer", "/live-sla")
    mockFetchOnce(200, [DECLINED])
    renderWithToasts(<LiveSlaPage />)
    await waitFor(() => expect(screen.getByText("No open cases")).toBeInTheDocument())
  })
})
