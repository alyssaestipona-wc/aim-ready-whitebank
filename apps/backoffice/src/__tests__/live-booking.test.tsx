import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import LiveBookingPage from "@/app/(console)/live-booking/page"

import { renderWithToasts, setup } from "./helpers"

const BOOKING_ITEM = {
  id: "app-booking-1",
  applicantName: "Juan Dela Cruz",
  productCode: "PL",
  amount: 15_000_000,
  tenor: 24,
  stage: "Booking",
  outcome: "approve",
  grade: "A",
  assigneeId: null,
  referralReason: "",
  slaHoursLeft: null,
}

const PENDING_CHECKER_ITEM = { ...BOOKING_ITEM, id: "app-booking-2", stage: "Pending checker" }
const OFFER_ITEM = { ...BOOKING_ITEM, id: "app-offer-1", stage: "Offer" }

const EMPTY_RECONCILIATION = { bookingsSent: 0, accountsConfirmed: 0, openExceptions: 0, duplicatesDetected: 0 }

const PASSING_CHECKLIST = {
  ok: true,
  items: [
    { label: "Approvals complete", pass: true, value: "₱150,000.00 / 24 months" },
    { label: "Documents signed", pass: true, value: "Agreement, note signed" },
    { label: "KYC valid within 12 months", pass: true, value: "Within validity window" },
    { label: "Disbursement account verified", pass: true, value: "SIM-borrower-1" },
  ],
}

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

/** Every page load (initial mount, or after an action) fetches the exceptions queue and reconciliation counts, in that order, right after the main list. */
function queueExtras(exceptions: unknown[] = [], reconciliation: unknown = EMPTY_RECONCILIATION) {
  mockFetchOnce(200, exceptions)
  mockFetchOnce(200, reconciliation)
}

describe("real booking queue", () => {
  it("renders only Booking and Pending checker rows, filtering out other stages", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [BOOKING_ITEM, PENDING_CHECKER_ITEM, OFFER_ITEM])
    queueExtras()
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByText("app-booking-1")).toBeInTheDocument())
    expect(screen.getByText("app-booking-2")).toBeInTheDocument()
    expect(screen.queryByText("app-offer-1")).not.toBeInTheDocument()
  })

  it("disables Submit for booking until the row is selected and its checklist passes", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [BOOKING_ITEM])
    queueExtras()
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit for booking" })).toBeDisabled())

    mockFetchOnce(200, PASSING_CHECKLIST)
    await userEvent.click(screen.getByText("app-booking-1"))
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit for booking" })).toBeEnabled())
    expect(screen.getByText("Approvals complete")).toBeInTheDocument()
    expect(screen.getByText("Disbursement account verified")).toBeInTheDocument()
  })

  it("blocks submit while any checklist item fails, with a tooltip naming the gap", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [BOOKING_ITEM])
    queueExtras()
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit for booking" })).toBeDisabled())

    mockFetchOnce(200, {
      ok: true,
      items: [
        ...PASSING_CHECKLIST.items.slice(0, 2),
        { label: "KYC valid within 12 months", pass: false, value: "Borrower's registration is more than 12 months old" },
        PASSING_CHECKLIST.items[3],
      ],
    })
    await userEvent.click(screen.getByText("app-booking-1"))
    await waitFor(() => expect(screen.getByText("Borrower's registration is more than 12 months old")).toBeInTheDocument())
    const button = screen.getByRole("button", { name: "Submit for booking" })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute("title", "Complete every checklist item first")
  })

  it("shows a Submit for booking button to ops on a Booking-stage row, and submits it once its checklist passes", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [BOOKING_ITEM])
    queueExtras()
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit for booking" })).toBeInTheDocument())

    mockFetchOnce(200, PASSING_CHECKLIST)
    await userEvent.click(screen.getByText("app-booking-1"))
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit for booking" })).toBeEnabled())

    mockFetchOnce(200, { ok: true, stage: "Pending checker" })
    mockFetchOnce(200, [PENDING_CHECKER_ITEM])
    queueExtras()
    await userEvent.click(screen.getByRole("button", { name: "Submit for booking" }))
    await waitFor(() => expect(screen.queryByRole("button", { name: "Submit for booking" })).not.toBeInTheDocument())
  })

  it("does not show Submit for booking to a non-ops role", async () => {
    setup("opssup", "/live-booking")
    mockFetchOnce(200, [BOOKING_ITEM])
    queueExtras()
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByText("app-booking-1")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Submit for booking" })).not.toBeInTheDocument()
  })

  it("shows a Check button to opssup on a Pending checker row, and checks it", async () => {
    setup("opssup", "/live-booking")
    mockFetchOnce(200, [PENDING_CHECKER_ITEM])
    queueExtras()
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Check" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true, stage: "Disbursed", loanNo: "LN-APPBOOKI" })
    mockFetchOnce(200, [])
    queueExtras()
    await userEvent.click(screen.getByRole("button", { name: "Check" }))
    await waitFor(() => expect(screen.getByText("No applications awaiting booking")).toBeInTheDocument())
  })

  it("does not show Check to a non-opssup role", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [PENDING_CHECKER_ITEM])
    queueExtras()
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByText("app-booking-2")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Check" })).not.toBeInTheDocument()
  })

  it("surfaces the server's refusal via toast when checking fails (e.g. same-actor refusal)", async () => {
    setup("opssup", "/live-booking")
    mockFetchOnce(200, [PENDING_CHECKER_ITEM])
    queueExtras()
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

describe("booking exceptions and reconciliation", () => {
  const EXCEPTION_ITEM = {
    applicationId: "app-exc-1",
    productCode: "PL",
    amount: 15_000_000,
    tenor: 24,
    idempotencyKey: "bk-exc-1",
    failureReason: "Core banking is currently unavailable. Try again later.",
    attempts: 2,
  }

  it("lists a failed booking with its failure reason, idempotency key, and attempt count", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [])
    queueExtras([EXCEPTION_ITEM])
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByText("app-exc-1")).toBeInTheDocument())
    expect(screen.getByText(EXCEPTION_ITEM.failureReason)).toBeInTheDocument()
    expect(screen.getByText("bk-exc-1")).toBeInTheDocument()
    expect(screen.getByText("2")).toBeInTheDocument()
  })

  it("retries a failed booking by resubmitting with its existing idempotency key", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [])
    queueExtras([EXCEPTION_ITEM])
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Retry booking" })).toBeInTheDocument())

    let submittedBody: string | undefined
    vi.mocked(fetch).mockImplementationOnce(async (_url, init) => {
      submittedBody = init?.body as string
      return new Response(JSON.stringify({ ok: true, stage: "Pending checker" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    })
    mockFetchOnce(200, [])
    queueExtras()
    await userEvent.click(screen.getByRole("button", { name: "Retry booking" }))
    await waitFor(() => expect(screen.getByText("Resubmitted for booking")).toBeInTheDocument())
    expect(submittedBody && JSON.parse(submittedBody)).toEqual({ idempotencyKey: "bk-exc-1" })
  })

  it("does not show Retry booking to a non-ops role", async () => {
    setup("opssup", "/live-booking")
    mockFetchOnce(200, [])
    queueExtras([EXCEPTION_ITEM])
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByText("app-exc-1")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Retry booking" })).not.toBeInTheDocument()
  })

  it("shows real reconciliation counts", async () => {
    setup("ops", "/live-booking")
    mockFetchOnce(200, [])
    queueExtras([], { bookingsSent: 5, accountsConfirmed: 3, openExceptions: 1, duplicatesDetected: 0 })
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByText("5")).toBeInTheDocument())
    expect(screen.getByText("3")).toBeInTheDocument()
    expect(screen.getByText("Duplicates detected")).toBeInTheDocument()
  })

  it("does not fetch or show exceptions/reconciliation for a role that cannot submit or check", async () => {
    setup("officer", "/live-booking")
    mockFetchOnce(200, [])
    renderWithToasts(<LiveBookingPage />)
    await waitFor(() => expect(screen.getByText("No applications awaiting booking")).toBeInTheDocument())
    expect(screen.queryByText("Reconciliation · live")).not.toBeInTheDocument()
  })
})
