import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import MyApplicationsPage from "@/app/my-applications/page"
import { renderPage, resetAll } from "@/test/utils"

const SESSION_COOKIE = "wbl_borrower_session"

function base64url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj)).toString("base64url")
}

/** A real-shaped (unsigned) session token `decodeSessionToken` can parse - the browser never checks the signature. */
function fakeToken(email = "juan.delacruz@email.com") {
  const payload = {
    typ: "session",
    sub: "borrower-1",
    tenantId: "kalinaw",
    appScope: "borrower",
    role: "borrower",
    email,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  }
  return `h.${base64url(payload)}.s`
}

function signIn(email?: string) {
  document.cookie = `${SESSION_COOKIE}=${encodeURIComponent(fakeToken(email))}; path=/`
}

const ITEM = {
  id: "app-1",
  productCode: "PL",
  amount: 15_000_000,
  tenor: 24,
  stage: "Review",
  outcome: "pending",
  declineReasonCode: null,
  createdAt: "2026-11-28T06:00:00.000Z",
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
}

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(async () => jsonResponse(status, body))
}

const LOAN_VIEW = {
  account: {
    id: "loan-1",
    applicationId: "app-1",
    loanNo: "LN-0001",
    principal: 15_000_000,
    tenor: 14,
    grade: "B",
    monthlyPayment: 1_200_000,
    disbursements: [{ type: "borrower_account", ref: "SIM-borrower-1", label: "your Kalinaw account", amount: 15_000_000 }],
    status: "Active",
    disbursedAt: "2026-11-29T06:00:00.000Z",
  },
  schedule: Array.from({ length: 14 }, (_, i) => ({
    period: i + 1,
    payment: 1_200_000,
    balance: 15_000_000 - 1_200_000 * (i + 1),
  })),
  transactions: [{ type: "disbursement", amount: 15_000_000, at: "2026-11-29T06:00:00.000Z", to: { type: "borrower_account", ref: "SIM-borrower-1", label: "your Kalinaw account" } }],
  netProceeds: 14_700_000,
  effectiveRatePct: 21.34,
}

describe("my-applications (real)", () => {
  beforeEach(() => resetAll())

  it("renders real applications from apps/api", async () => {
    signIn()
    mockFetchOnce(200, [ITEM])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByText(/We're reviewing your application/)).toBeInTheDocument())
    expect(screen.getByText("Signed in as juan.delacruz@email.com")).toBeInTheDocument()
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit]
    expect(url).toContain("/applications/mine")
    expect((init.headers as Record<string, string>)["Authorization"]).toContain("Bearer ")
  })

  it("keeps showing a declined application with its final status", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Declined", outcome: "decline", declineReasonCode: "Insufficient verified income" }])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByText("Not approved")).toBeInTheDocument())
    expect(screen.getByText(/verify enough income/)).toBeInTheDocument()
  })

  it("reads an Approval-stage application as in review, never showing the word Approval", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Approval" }])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByText("In review")).toBeInTheDocument())
    expect(screen.queryByText(/Approval/)).not.toBeInTheDocument()
  })

  it("shows a distinct error when the session cookie is missing", async () => {
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
    expect(screen.getByRole("alert")).toHaveTextContent("Your session has ended. Sign in again.")
  })

  it("refetches on window focus", async () => {
    signIn()
    mockFetchOnce(200, [ITEM])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByText(/We're reviewing your application/)).toBeInTheDocument())

    mockFetchOnce(200, [{ ...ITEM, stage: "Offer" }])
    fireEvent(window, new Event("focus"))
    await waitFor(() => expect(screen.getByText("Approved")).toBeInTheDocument())
  })

  it("refetches on a 30s interval", async () => {
    signIn()
    vi.useFakeTimers({ shouldAdvanceTime: false })
    try {
      mockFetchOnce(200, [ITEM])
      renderPage(<MyApplicationsPage />, "/my-applications")
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(screen.getByText(/We're reviewing your application/)).toBeInTheDocument()

      mockFetchOnce(200, [{ ...ITEM, stage: "Disbursed" }])
      // Reaching Disbursed renders the real loan view (SS-3), which fires
      // its own fetch - queue its response too so it doesn't fall through
      // to the shared fetch mock's "unmocked fetch" catch-all.
      mockFetchOnce(200, LOAN_VIEW)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(screen.getByText("Funds released")).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it("drops a stale in-flight response once a newer request has started", async () => {
    signIn()
    let resolveFirst!: (res: Response) => void
    const first = new Promise<Response>((resolve) => {
      resolveFirst = resolve
    })
    vi.mocked(fetch).mockImplementationOnce(() => first)
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByLabelText("Loading")).toBeInTheDocument())

    mockFetchOnce(200, [{ ...ITEM, stage: "Offer" }])
    fireEvent(window, new Event("focus"))
    await waitFor(() => expect(screen.getByText("Approved")).toBeInTheDocument())

    await act(async () => {
      resolveFirst(jsonResponse(200, [{ ...ITEM, stage: "Withdrawn" }]))
    })
    expect(screen.getByText("Approved")).toBeInTheDocument()
    expect(screen.queryByText("Closed")).not.toBeInTheDocument()
  })
})

const DISCLOSURE = {
  principal: 9_000_000,
  months: 12,
  monthlyPayment: 787_500,
  lastPayment: 787_500,
  fee: 180_000,
  netProceeds: 8_820_000,
  totalOfPayments: 9_450_000,
  financeCharge: 630_000,
  effectiveRatePct: 19.56,
}

describe("loan terms (real disclosure)", () => {
  beforeEach(() => resetAll())

  it("does not show the loan-terms toggle for a non-Offer-stage application", async () => {
    signIn()
    mockFetchOnce(200, [ITEM])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByText(/We're reviewing your application/)).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "View loan terms" })).not.toBeInTheDocument()
  })

  it("fetches and shows the real disclosure for an Offer-stage application when opened", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Offer" }])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByRole("button", { name: "View loan terms" })).toBeInTheDocument())

    mockFetchOnce(200, DISCLOSURE)
    await userEvent.click(screen.getByRole("button", { name: "View loan terms" }))
    await waitFor(() => expect(screen.getByText("₱90,000")).toBeInTheDocument())
    expect(screen.getByText("19.56%")).toBeInTheDocument()
    const lastCall = vi.mocked(fetch).mock.calls.at(-1) as [string, RequestInit]
    expect(lastCall[0]).toContain("/applications/app-1/disclosure")
  })

  it("shows a distinct error when the disclosure fetch fails, without breaking the rest of the list", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Offer" }])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByRole("button", { name: "View loan terms" })).toBeInTheDocument())

    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    await userEvent.click(screen.getByRole("button", { name: "View loan terms" }))
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
    expect(screen.getByRole("alert")).toHaveTextContent("We can't load your loan terms right now.")
    expect(screen.getByText("You're approved")).toBeInTheDocument()
  })

  it("hides the terms again when toggled closed", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Offer" }])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByRole("button", { name: "View loan terms" })).toBeInTheDocument())

    mockFetchOnce(200, DISCLOSURE)
    await userEvent.click(screen.getByRole("button", { name: "View loan terms" }))
    await waitFor(() => expect(screen.getByText("₱90,000")).toBeInTheDocument())

    await userEvent.click(screen.getByRole("button", { name: "Hide loan terms" }))
    expect(screen.queryByText("₱90,000")).not.toBeInTheDocument()
  })
})

describe("loan view (real, SS-3)", () => {
  beforeEach(() => resetAll())

  it("does not show the loan view for a non-Disbursed-stage application", async () => {
    signIn()
    mockFetchOnce(200, [ITEM])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByText(/We're reviewing your application/)).toBeInTheDocument())
    expect(screen.queryByText("Read live from core banking")).not.toBeInTheDocument()
  })

  it("shows the real loan, labeling the account/balance/schedule as core banking but NOT release details/effective rate", async () => {
    signIn()
    // A Disbursed-stage application renders LoanView in the very same
    // render as the list itself (not a later transition), which fires its
    // own fetch right away - both responses must be queued before render.
    mockFetchOnce(200, [{ ...ITEM, stage: "Disbursed" }])
    mockFetchOnce(200, LOAN_VIEW)
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByText("LN-0001")).toBeInTheDocument())
    expect(screen.getByText("₱150,000.00")).toBeInTheDocument()
    expect(screen.getByText("21.34% a year")).toBeInTheDocument()

    // Exactly one core-banking label, covering the account/balance/schedule
    // only - never duplicated onto the release-details figures.
    expect(screen.getAllByText("Read live from core banking")).toHaveLength(1)
    expect(screen.getByText("Release details and effective rate are calculated figures, not read from core banking.")).toBeInTheDocument()

    const lastCall = vi.mocked(fetch).mock.calls.at(-1) as [string, RequestInit]
    expect(lastCall[0]).toContain("/applications/app-1/loan")
  })

  it("paginates the repayment schedule 12 per page", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Disbursed" }])
    mockFetchOnce(200, LOAN_VIEW)
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByText("Payment 1")).toBeInTheDocument())
    expect(screen.getAllByText(/^Payment \d+$/)).toHaveLength(12)
    expect(screen.queryByText("Payment 13")).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "2" }))
    await waitFor(() => expect(screen.getByText("Payment 13")).toBeInTheDocument())
    expect(screen.getByText("Payment 14")).toBeInTheDocument()
    expect(screen.queryByText("Payment 1")).not.toBeInTheDocument()
  })

  it("shows a distinct error when the loan fetch fails, without breaking the rest of the card", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Disbursed" }])
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
    expect(screen.getByRole("alert")).toHaveTextContent("We can't load your loan right now.")
    expect(screen.getByText("Funds released")).toBeInTheDocument()
  })
})

describe("accept offer (real, DOC-4)", () => {
  beforeEach(() => resetAll())

  it("accepts the offer once acknowledged, then refreshes the list", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Offer" }])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByRole("button", { name: "Accept offer" })).toBeInTheDocument())
    expect(screen.getByRole("button", { name: "Accept offer" })).toBeDisabled()

    await userEvent.click(screen.getByLabelText(/I.ve read and understood the disclosure statement/))
    expect(screen.getByRole("button", { name: "Accept offer" })).toBeEnabled()

    mockFetchOnce(200, { ok: true, checklist: [] })
    mockFetchOnce(200, [{ ...ITEM, stage: "Documentation" }])
    await userEvent.click(screen.getByRole("button", { name: "Accept offer" }))

    await waitFor(() => expect(screen.getByText("Sign your closing documents")).toBeInTheDocument())
    const [url, init] = vi.mocked(fetch).mock.calls.at(-2) as [string, RequestInit]
    expect(url).toContain("/applications/app-1/accept-offer")
    expect(JSON.parse(init.body as string)).toEqual({ acknowledged: true })
  })

  it("shows the server's refusal without changing stage", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Offer" }])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByRole("button", { name: "Accept offer" })).toBeInTheDocument())

    await userEvent.click(screen.getByLabelText(/I.ve read and understood the disclosure statement/))
    mockFetchOnce(200, { ok: false, error: "No offer right now." })
    await userEvent.click(screen.getByRole("button", { name: "Accept offer" }))

    await waitFor(() => expect(screen.getByText("No offer right now.")).toBeInTheDocument())
    expect(screen.getByText("You're approved")).toBeInTheDocument()
  })
})

describe("sign documents (real, SIMULATED e-signature, DOC-4)", () => {
  beforeEach(() => resetAll())

  it("signs with a typed name and agreement, then refreshes the list", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Documentation" }])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign documents" })).toBeInTheDocument())

    await userEvent.type(screen.getByLabelText("Type your full name to sign"), "Juan Dela Cruz")
    await userEvent.click(screen.getByLabelText(/I agree to sign these documents electronically/))

    mockFetchOnce(200, { ok: true, stage: "Booking", checklist: [] })
    mockFetchOnce(200, [{ ...ITEM, stage: "Booking" }])
    await userEvent.click(screen.getByRole("button", { name: "Sign documents" }))

    await waitFor(() => expect(screen.getByText("Setting up your loan")).toBeInTheDocument())
    const [url, init] = vi.mocked(fetch).mock.calls.at(-2) as [string, RequestInit]
    expect(url).toContain("/applications/app-1/sign-documents")
    expect(JSON.parse(init.body as string)).toEqual({ typedName: "Juan Dela Cruz", agree: true })
  })

  it("shows the server's name-mismatch refusal", async () => {
    signIn()
    mockFetchOnce(200, [{ ...ITEM, stage: "Documentation" }])
    renderPage(<MyApplicationsPage />, "/my-applications")
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign documents" })).toBeInTheDocument())

    await userEvent.type(screen.getByLabelText("Type your full name to sign"), "Someone Else")
    await userEvent.click(screen.getByLabelText(/I agree to sign these documents electronically/))
    mockFetchOnce(200, {
      ok: false,
      error: "Type your name exactly as it appears on your account: Juan Dela Cruz.",
    })
    await userEvent.click(screen.getByRole("button", { name: "Sign documents" }))

    await waitFor(() =>
      expect(screen.getByText("Type your name exactly as it appears on your account: Juan Dela Cruz.")).toBeInTheDocument(),
    )
  })
})
