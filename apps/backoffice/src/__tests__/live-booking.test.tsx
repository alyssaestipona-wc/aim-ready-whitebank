import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import LiveBookingPage from "@/app/(console)/live-booking/page"

import { renderWithToasts, setup } from "./helpers"

const BOOKING_ITEM = {
  id: "app-booking-1",
  productCode: "PL",
  amount: 15_000_000,
  tenor: 24,
  stage: "Booking",
  outcome: "approve",
  grade: "A",
  assigneeId: null,
  slaHoursLeft: null,
}

const PENDING_CHECKER_ITEM = { ...BOOKING_ITEM, id: "app-booking-2", stage: "Pending checker" }
const OFFER_ITEM = { ...BOOKING_ITEM, id: "app-offer-1", stage: "Offer" }

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

describe("real booking queue", () => {
  it("renders only Booking and Pending checker rows, filtering out other stages", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [BOOKING_ITEM, PENDING_CHECKER_ITEM, OFFER_ITEM])
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByText("app-booking-1")).toBeInTheDocument())
    expect(screen.getByText("app-booking-2")).toBeInTheDocument()
    expect(screen.queryByText("app-offer-1")).not.toBeInTheDocument()
  })

  it("shows a Submit for booking button to ops on a Booking-stage row, and submits it", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [BOOKING_ITEM])
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit for booking" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true, stage: "Pending checker" })
    mockFetchOnce(200, [PENDING_CHECKER_ITEM])
    await userEvent.click(screen.getByRole("button", { name: "Submit for booking" }))
    await waitFor(() => expect(screen.queryByRole("button", { name: "Submit for booking" })).not.toBeInTheDocument())
  })

  it("does not show Submit for booking to a non-ops role", async () => {
    setup("opssup", "/live-booking")
    mockFetchOnce(200, [BOOKING_ITEM])
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByText("app-booking-1")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Submit for booking" })).not.toBeInTheDocument()
  })

  it("shows a Check button to opssup on a Pending checker row, and checks it", async () => {
    setup("opssup", "/live-booking")
    mockFetchOnce(200, [PENDING_CHECKER_ITEM])
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true, stage: "Disbursed", loanNo: "LN-APPBOOKI" })
    mockFetchOnce(200, [])
    await userEvent.click(screen.getByRole("button", { name: "Check" }))
    await waitFor(() => expect(screen.getByText("No applications awaiting booking")).toBeInTheDocument())
  })

  it("does not show Check to a non-opssup role", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [PENDING_CHECKER_ITEM])
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByText("app-booking-2")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Check" })).not.toBeInTheDocument()
  })

  it("surfaces the server's refusal via toast when checking fails (e.g. same-actor refusal)", async () => {
    setup("opssup", "/live-booking")
    mockFetchOnce(200, [PENDING_CHECKER_ITEM])
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: false, error: "You submitted this booking. A different user must check it." })
    await userEvent.click(screen.getByRole("button", { name: "Check" }))
    await waitFor(() =>
      expect(screen.getByText("You submitted this booking. A different user must check it.")).toBeInTheDocument(),
    )
  })

  it("shows a distinct error when the list endpoint fails", async () => {
    setup("ops", "/live-booking")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })
})
