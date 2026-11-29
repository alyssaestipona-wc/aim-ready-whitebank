import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import LiveApplicationsPage from "@/app/(console)/live-applications/page"
import LiveApplicationDetailPage from "@/app/(console)/live-applications/[id]/page"
import LiveApprovalsPage from "@/app/(console)/live-approvals/page"
import SigningPage from "@/app/(console)/signing/page"

import { renderWithToasts, setup } from "./helpers"

const LIST_ITEM = {
  id: "app-1",
  applicantName: "Juan Dela Cruz",
  productCode: "PL",
  amount: 15_000_000,
  tenor: 24,
  stage: "Offer",
  outcome: "approve",
  grade: "A",
  assigneeId: null,
  referralReason: "",
  slaHoursLeft: null,
}

const DETAIL = {
  id: "app-1",
  tenantId: "kalinaw",
  borrowerId: "borrower-1",
  productCode: "PL",
  amount: 15_000_000,
  tenor: 24,
  income: 6_800_000,
  obligations: 750_000,
  purpose: "Home improvement",
  stage: "Offer",
  assigneeId: null,
  slaHoursLeft: null,
  infoRequestItems: null,
  infoRequestMessage: null,
  recommendation: null,
  aiRecommendation: null,
  reviewerId: null,
  declineReasonCode: null,
  decidedAt: null,
  decision: {
    outcome: "approve",
    score: 720,
    grade: "A",
    pd: 0.03,
    rules: [{ id: "age", name: "Age within range", res: "p", val: "36" }],
    bands: { approve: 650, decline: 500 },
    trigger: "",
    reasons: [{ t: "Strong bureau file", pos: true }],
    ruleSetVersion: "2026.1",
    modelVersion: "sim-1",
    inputs: {
      product: "PL",
      amount: 15_000_000,
      age: 36,
      sanctions: false,
      defaulted: false,
      bureau: "Full file",
      years: 7,
      dti: 0,
      mismatch: 0,
      stable: true,
    },
  },
  createdAt: "2026-11-28T06:00:00.000Z",
  consents: [
    { kind: "credit_check", capturedAt: "2026-11-28T06:00:00.000Z", termsVersion: "v3.2" },
    { kind: "data_processing", capturedAt: "2026-11-28T06:00:00.000Z", termsVersion: "v3.2" },
    { kind: "terms", capturedAt: "2026-11-28T06:00:00.000Z", termsVersion: "v3.2" },
  ],
  history: [
    { at: "2026-11-28T06:00:00.000Z", what: "Application submitted", who: "borrower-1" },
  ],
  documents: [
    { itemId: "gov-id", label: "Government ID", status: "Missing", downloadable: false, remindedAt: null },
    { itemId: "income-proof", label: "Payslip", status: "Missing", downloadable: false, remindedAt: null },
  ],
  bankStatementAnalysis: null,
  borrowerProfile: null,
}

const REVIEW_DETAIL = { ...DETAIL, stage: "Review", assigneeId: "officer", aiRecommendation: { decision: "approve", amount: 15_000_000, tenor: 24 } }

const APPROVAL_DETAIL = {
  ...DETAIL,
  stage: "Approval",
  aiRecommendation: { decision: "approve", amount: 15_000_000, tenor: 24 },
  recommendation: {
    by: "officer",
    decision: "approve",
    amount: 15_000_000,
    tenor: 24,
    reasonCode: null,
    overrideLevel: null,
    note: null,
    recommendedAt: "2026-11-28T06:00:00.000Z",
  },
}

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

describe("real applications list", () => {
  it("renders real rows from apps/api", async () => {
    setup("officer", "/live-applications")
    mockFetchOnce(200, [LIST_ITEM])
    renderWithToasts(<LiveApplicationsPage />)
    await waitFor(() => expect(screen.getByText("app-1")).toBeInTheDocument())
    expect(screen.getByText("approve")).toBeInTheDocument()
  })

  it("shows a distinct error when the service is unreachable", async () => {
    setup("officer", "/live-applications")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderWithToasts(<LiveApplicationsPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })

  it("defaults to the My queue tab, requesting queue=mine", async () => {
    setup("officer", "/live-applications")
    mockFetchOnce(200, [LIST_ITEM])
    renderWithToasts(<LiveApplicationsPage />)
    await waitFor(() => expect(screen.getByText("app-1")).toBeInTheDocument())
    const [url] = vi.mocked(fetch).mock.calls[0] as [string]
    expect(url).toContain("queue=mine")
  })

  it("requests queue=unassigned on the Unassigned tab and shows a Pick button for an officer", async () => {
    setup("officer", "/live-applications")
    mockFetchOnce(200, [LIST_ITEM])
    renderWithToasts(<LiveApplicationsPage />)
    await waitFor(() => expect(screen.getByText("app-1")).toBeInTheDocument())

    mockFetchOnce(200, [{ ...LIST_ITEM, stage: "Review" }])
    await userEvent.click(screen.getByRole("tab", { name: "Unassigned" }))
    await waitFor(() => expect(screen.getByRole("button", { name: "Pick" })).toBeInTheDocument())
    const lastCall = vi.mocked(fetch).mock.calls.at(-1) as [string]
    expect(lastCall[0]).toContain("queue=unassigned")
  })

  it("does not show a Pick button for a non-officer role", async () => {
    setup("approver", "/live-applications")
    mockFetchOnce(200, [])
    renderWithToasts(<LiveApplicationsPage />)
    await waitFor(() => expect(screen.getByText("Queue is clear")).toBeInTheDocument())

    mockFetchOnce(200, [{ ...LIST_ITEM, stage: "Review" }])
    await userEvent.click(screen.getByRole("tab", { name: "Unassigned" }))
    await waitFor(() => expect(screen.getByText("app-1")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Pick" })).not.toBeInTheDocument()
  })

  it("picks an application and refetches the Unassigned tab", async () => {
    setup("officer", "/live-applications")
    mockFetchOnce(200, [])
    renderWithToasts(<LiveApplicationsPage />)
    await waitFor(() => expect(screen.getByText("Queue is clear")).toBeInTheDocument())

    mockFetchOnce(200, [{ ...LIST_ITEM, stage: "Review" }])
    await userEvent.click(screen.getByRole("tab", { name: "Unassigned" }))
    await waitFor(() => expect(screen.getByRole("button", { name: "Pick" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true })
    mockFetchOnce(200, [])
    await userEvent.click(screen.getByRole("button", { name: "Pick" }))
    await waitFor(() => expect(screen.getByText("Queue is clear")).toBeInTheDocument())
  })
})

describe("real application detail", () => {
  it("renders the decision summary and consent records", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Application app-1")).toBeInTheDocument())
    expect(screen.getByText("approve")).toBeInTheDocument()
    expect(screen.getByText(/Strong bureau file/)).toBeInTheDocument()
    expect(screen.getByText("credit_check")).toBeInTheDocument()
  })

  it("renders the activity history newest-first, with its not-a-full-log note", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, {
      ...DETAIL,
      history: [
        { at: "2026-11-28T10:00:00.000Z", what: "Approved", who: "approver-1" },
        { at: "2026-11-28T08:00:00.000Z", what: "Recommended: approve", who: "officer-1" },
        { at: "2026-11-28T06:00:00.000Z", what: "Application submitted", who: "borrower-1" },
      ],
    })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Activity history")).toBeInTheDocument())
    expect(screen.getByText(/not a full action log/)).toBeInTheDocument()
    const rows = screen.getAllByRole("row").map((r) => r.textContent)
    const decidedRow = rows.findIndex((r) => r?.includes("Approved"))
    const recommendedRow = rows.findIndex((r) => r?.includes("Recommended: approve"))
    const submittedRow = rows.findIndex((r) => r?.includes("Application submitted"))
    expect(decidedRow).toBeGreaterThan(-1)
    expect(recommendedRow).toBeGreaterThan(decidedRow)
    expect(submittedRow).toBeGreaterThan(recommendedRow)
  })

  it("renders a short activity history sensibly (just submission)", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Application submitted")).toBeInTheDocument())
    expect(screen.getByText("borrower-1")).toBeInTheDocument()
  })

  it("shows a distinct error when the token is missing", async () => {
    setup(null, "/live-applications/app-1", "", { id: "app-1" })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })
})

describe("approve/decline/return on a recommended application", () => {
  it("shows Approve/Decline/Return to an approver while the application is in Approval", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument())
    expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Return to officer" })).toBeInTheDocument()
  })

  it("hides the actions once the application is already decided", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, DETAIL) // stage: "Offer"
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Application app-1")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Decline" })).not.toBeInTheDocument()
  })

  it("hides the actions from a non-approver role", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Application app-1")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument()
  })

  it("hides the actions while the application has no recommendation yet (Review stage)", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, REVIEW_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Application app-1")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument()
  })

  it("shows the officer's recommendation before deciding", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Officer recommendation")).toBeInTheDocument())
    const card = screen.getByText("Officer recommendation").closest("div")!
    expect(within(card).getByText(/Approve ₱150,000 \/ 24 months/)).toBeInTheDocument()
  })

  it("shows the previewed repayment and requires confirmation before approving", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true, monthlyPayment: 712_000 })
    await userEvent.click(screen.getByRole("button", { name: "Approve" }))
    await waitFor(() => expect(screen.getByText(/₱7,120/)).toBeInTheDocument())
    // Previewing is read-only: approving still hasn't been sent.
    expect(screen.queryByRole("button", { name: "Confirm approval" })).toBeInTheDocument()
  })

  it("approves and refetches the application, now showing Offer, only after confirming", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true, monthlyPayment: 712_000 })
    await userEvent.click(screen.getByRole("button", { name: "Approve" }))
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm approval" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true, stage: "Offer", monthlyPayment: 712_000 })
    mockFetchOnce(200, { ...DETAIL, stage: "Offer" })
    await userEvent.click(screen.getByRole("button", { name: "Confirm approval" }))
    await waitFor(() => expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument())
  })

  it("cancelling the approve confirmation sends nothing", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true, monthlyPayment: 712_000 })
    await userEvent.click(screen.getByRole("button", { name: "Approve" }))
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm approval" })).toBeInTheDocument())

    const callsBefore = vi.mocked(fetch).mock.calls.length
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
    await waitFor(() => expect(screen.queryByRole("button", { name: "Confirm approval" })).not.toBeInTheDocument())
    expect(vi.mocked(fetch).mock.calls.length).toBe(callsBefore)
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument()
  })

  it("shows a distinct error in the dialog when the preview fetch fails, and Decline/Return work once it's cancelled", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument())

    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    await userEvent.click(screen.getByRole("button", { name: "Approve" }))
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
    await waitFor(() => expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument())
    expect(screen.getByRole("button", { name: "Return to officer" })).toBeInTheDocument()
  })

  it("requires a reason before declining", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument())
    await userEvent.click(screen.getByRole("button", { name: "Decline" }))
    expect(screen.getByText("Choose a reason before declining.")).toBeInTheDocument()
  })

  it("declines with a chosen reason and refetches, now showing Declined", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument())

    await userEvent.selectOptions(screen.getByLabelText("Decline reason"), "Insufficient verified income")
    mockFetchOnce(200, { ok: true, stage: "Declined" })
    mockFetchOnce(200, { ...DETAIL, stage: "Declined" })
    await userEvent.click(screen.getByRole("button", { name: "Decline" }))
    await waitFor(() => expect(screen.queryByRole("button", { name: "Decline" })).not.toBeInTheDocument())
  })

  it("refuses to approve own recommendation inline, without a network call", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, { ...APPROVAL_DETAIL, recommendation: { ...APPROVAL_DETAIL.recommendation, by: "approver" } })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument())
    const callsBefore = vi.mocked(fetch).mock.calls.length
    await userEvent.click(screen.getByRole("button", { name: "Approve" }))
    expect(screen.getByText("You recommended this case. A different approver must decide it.")).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.length).toBe(callsBefore)
  })

  it("shows the server's refusal when the decide request is above authority", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true, monthlyPayment: 712_000 })
    await userEvent.click(screen.getByRole("button", { name: "Approve" }))
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm approval" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: false, error: "This application is above your delegated authority (limit ₱1,000,000.00, grades A–C)." })
    await userEvent.click(screen.getByRole("button", { name: "Confirm approval" }))
    await waitFor(() => expect(screen.getByText(/above your delegated authority/)).toBeInTheDocument())
  })

  it("returns the application to the officer and refetches, now showing Review", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, APPROVAL_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Return to officer" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true })
    mockFetchOnce(200, REVIEW_DETAIL)
    await userEvent.click(screen.getByRole("button", { name: "Return to officer" }))
    await waitFor(() => expect(screen.queryByRole("button", { name: "Return to officer" })).not.toBeInTheDocument())
  })
})

describe("recommend a decision", () => {
  it("shows the recommend form to the owning officer on a Review-stage application", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, REVIEW_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Send recommendation" })).toBeInTheDocument())
    expect(screen.getByText(/AI recommendation: approve ₱150,000 \/ 24 months/)).toBeInTheDocument()
  })

  it("does not show the recommend form to a non-owning staff user", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, { ...REVIEW_DETAIL, assigneeId: "someone-else" })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Application app-1")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Send recommendation" })).not.toBeInTheDocument()
  })

  it("refuses a differing recommendation with no reason code, inline, without a network call", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, REVIEW_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Send recommendation" })).toBeInTheDocument())

    await userEvent.selectOptions(screen.getByLabelText("Recommendation"), "counter")
    const amountInput = screen.getByLabelText("Recommended amount")
    await userEvent.clear(amountInput)
    await userEvent.type(amountInput, "90000")

    const callsBefore = vi.mocked(fetch).mock.calls.length
    await userEvent.click(screen.getByRole("button", { name: "Send recommendation" }))
    expect(screen.getByText("This differs from the AI recommendation. Choose a reason code.")).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.length).toBe(callsBefore)
  })

  it("sends a recommendation and refetches, now showing Approval", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, REVIEW_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Send recommendation" })).toBeInTheDocument())

    mockFetchOnce(200, { ok: true, stage: "Approval", overrideLevel: null })
    mockFetchOnce(200, APPROVAL_DETAIL)
    await userEvent.click(screen.getByRole("button", { name: "Send recommendation" }))
    await waitFor(() => expect(screen.getByText("Officer recommendation")).toBeInTheDocument())
  })
})

describe("SLA display", () => {
  it("flags a breached application in the list", async () => {
    setup("officer", "/live-applications")
    mockFetchOnce(200, [{ ...LIST_ITEM, slaHoursLeft: -3 }])
    renderWithToasts(<LiveApplicationsPage />)
    await waitFor(() => expect(screen.getByText(/breached/)).toBeInTheDocument())
  })

  it("shows hours left on the detail screen", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, { ...DETAIL, slaHoursLeft: 36 })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText(/36h left/)).toBeInTheDocument())
  })
})

describe("request and resolve information", () => {
  it("shows the request-information form to an officer on a Review-stage application", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, REVIEW_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Send request" })).toBeInTheDocument())
  })

  it("refuses to send with no items chosen", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, REVIEW_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Send request" })).toBeInTheDocument())
    await userEvent.click(screen.getByRole("button", { name: "Send request" }))
    expect(screen.getByText("Choose at least one item to request.")).toBeInTheDocument()
  })

  it("sends a request with at least one item and a message, then refetches", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, REVIEW_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Send request" })).toBeInTheDocument())

    await userEvent.click(screen.getByText("Bank statements, last 3 months"))
    await userEvent.type(screen.getByLabelText("Message to borrower"), "Please upload your statements.")

    mockFetchOnce(200, { ok: true })
    mockFetchOnce(200, { ...REVIEW_DETAIL, stage: "Info requested" })
    await userEvent.click(screen.getByRole("button", { name: "Send request" }))
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark resolved" })).toBeInTheDocument())
  })

  it("shows Mark resolved to an officer on an Info-requested application, and resolves it", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, {
      ...REVIEW_DETAIL,
      stage: "Info requested",
      infoRequestItems: ["ri1"],
      infoRequestMessage: "Please upload your statements.",
    })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark resolved" })).toBeInTheDocument())
    expect(screen.getByText("Please upload your statements.")).toBeInTheDocument()
    expect(screen.getByText("Bank statements, last 3 months")).toBeInTheDocument()

    mockFetchOnce(200, { ok: true })
    mockFetchOnce(200, REVIEW_DETAIL)
    await userEvent.click(screen.getByRole("button", { name: "Mark resolved" }))
    await waitFor(() => expect(screen.queryByRole("button", { name: "Mark resolved" })).not.toBeInTheDocument())
  })

  it("does not show request/resolve actions to a non-officer role", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, { ...REVIEW_DETAIL, stage: "Info requested" })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Application app-1")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Send request" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Mark resolved" })).not.toBeInTheDocument()
  })
})

const QUEUE_COUNTS = { mine: 2, team: 5, unassigned: 3, pastSla: 1, bankWideOpen: 42 }

describe("work-queue KPI tiles", () => {
  it("shows the applicant name and top referral reason columns", async () => {
    setup("officer", "/live-applications")
    mockFetchOnce(200, [{ ...LIST_ITEM, applicantName: "Carmela Bautista", referralReason: "Amount above auto-approval limit" }])
    renderWithToasts(<LiveApplicationsPage />)
    await waitFor(() => expect(screen.getByText("Carmela Bautista")).toBeInTheDocument())
    expect(screen.getByText("Amount above auto-approval limit")).toBeInTheDocument()
  })

  it("renders real queue-count KPI tiles once both fetches resolve", async () => {
    setup("officer", "/live-applications")
    mockFetchOnce(200, [LIST_ITEM])
    mockFetchOnce(200, QUEUE_COUNTS)
    renderWithToasts(<LiveApplicationsPage />)
    await waitFor(() => expect(screen.getByText("In my queue")).toBeInTheDocument())
    expect(screen.getByText("2")).toBeInTheDocument()
    expect(screen.getByText("5")).toBeInTheDocument()
    expect(screen.getByText("1")).toBeInTheDocument()
    expect(screen.getByText("42")).toBeInTheDocument()
  })

  it("renders no KPI tiles (rather than crashing) when the counts fetch fails", async () => {
    setup("officer", "/live-applications")
    mockFetchOnce(200, [LIST_ITEM])
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderWithToasts(<LiveApplicationsPage />)
    await waitFor(() => expect(screen.getByText("app-1")).toBeInTheDocument())
    expect(screen.queryByText("In my queue")).not.toBeInTheDocument()
  })
})

const SUMMARY = { waitingOnMe: 1, decidedToday: 2, overridesThisWeek: 3, medianMinutesToDecide: 90 }

describe("real approvals queue", () => {
  it("renders real Approval-stage applications and real KPI values", async () => {
    setup("approver", "/live-approvals")
    mockFetchOnce(200, [LIST_ITEM])
    mockFetchOnce(200, SUMMARY)
    renderWithToasts(<LiveApprovalsPage />)
    await waitFor(() => expect(screen.getByText("app-1")).toBeInTheDocument())
    expect(screen.getByText("1")).toBeInTheDocument()
    expect(screen.getByText("2")).toBeInTheDocument()
    expect(screen.getByText("3")).toBeInTheDocument()
    expect(screen.getByText("1.5 h")).toBeInTheDocument()
  })

  it("requests the Approval-stage list, not the full applications list", async () => {
    setup("approver", "/live-approvals")
    mockFetchOnce(200, [LIST_ITEM])
    mockFetchOnce(200, SUMMARY)
    renderWithToasts(<LiveApprovalsPage />)
    await waitFor(() => expect(screen.getByText("app-1")).toBeInTheDocument())
    const [url] = vi.mocked(fetch).mock.calls[0] as [string]
    expect(url).toContain("stage=Approval")
  })

  it("shows a distinct error when the list endpoint fails", async () => {
    setup("approver", "/live-approvals")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    mockFetchOnce(200, SUMMARY)
    renderWithToasts(<LiveApprovalsPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })

  it("shows a distinct error when the stats endpoint fails", async () => {
    setup("approver", "/live-approvals")
    mockFetchOnce(200, [LIST_ITEM])
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderWithToasts(<LiveApprovalsPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })
})

describe("document checklist", () => {
  it("renders the real checklist with correct statuses", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, {
      ...DETAIL,
      documents: [
        { itemId: "gov-id", label: "Government ID", status: "Received", downloadable: true, remindedAt: null },
        { itemId: "income-proof", label: "Payslip", status: "Verified", downloadable: true, remindedAt: null },
      ],
    })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Government ID")).toBeInTheDocument())
    expect(screen.getByText("Received")).toBeInTheDocument()
    expect(screen.getByText("Verified")).toBeInTheDocument()
  })

  it("renders the DOC-4 closing-document statuses, with no Verify button for them", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, {
      ...DETAIL,
      documents: [
        { itemId: "gov-id", label: "Government ID", status: "Missing", downloadable: false, remindedAt: null },
        { itemId: "income-proof", label: "Payslip", status: "Missing", downloadable: false, remindedAt: null },
        { itemId: "disclosure-statement", label: "Disclosure statement", status: "Acknowledged", downloadable: true, remindedAt: null },
        { itemId: "loan-agreement", label: "Loan agreement", status: "Sent for signature", downloadable: true, remindedAt: null },
        { itemId: "promissory-note", label: "Promissory note", status: "Signed", downloadable: true, remindedAt: null },
      ],
    })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Disclosure statement")).toBeInTheDocument())
    expect(screen.getByText("Acknowledged")).toBeInTheDocument()
    expect(screen.getByText("Sent for signature")).toBeInTheDocument()
    expect(screen.getByText("Signed")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Verify" })).not.toBeInTheDocument()
  })

  it("officer uploads a document for a Missing item and it becomes Received", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Documents")).toBeInTheDocument())

    await userEvent.selectOptions(screen.getByLabelText("Checklist item"), "gov-id")
    await userEvent.selectOptions(screen.getByLabelText("File"), "ok")
    mockFetchOnce(200, {
      ok: true,
      checklist: [
        { itemId: "gov-id", label: "Government ID", status: "Received", downloadable: true, remindedAt: null },
        { itemId: "income-proof", label: "Payslip", status: "Missing", downloadable: false, remindedAt: null },
      ],
    })
    mockFetchOnce(200, {
      ...DETAIL,
      documents: [
        { itemId: "gov-id", label: "Government ID", status: "Received", downloadable: true, remindedAt: null },
        { itemId: "income-proof", label: "Payslip", status: "Missing", downloadable: false, remindedAt: null },
      ],
    })
    await userEvent.click(screen.getByRole("button", { name: "Upload" }))
    await waitFor(() => expect(screen.getByText("Received")).toBeInTheDocument())
  })

  it("shows the server's refusal inline for a wrong-type or oversized upload", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Documents")).toBeInTheDocument())

    await userEvent.selectOptions(screen.getByLabelText("Checklist item"), "gov-id")
    await userEvent.selectOptions(screen.getByLabelText("File"), "type")
    mockFetchOnce(200, { ok: false, error: "Upload a PDF, JPG, or PNG file." })
    await userEvent.click(screen.getByRole("button", { name: "Upload" }))
    await waitFor(() => expect(screen.getByText("Upload a PDF, JPG, or PNG file.")).toBeInTheDocument())
  })

  it("refuses to upload with no item or file chosen", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Documents")).toBeInTheDocument())
    const callsBefore = vi.mocked(fetch).mock.calls.length
    await userEvent.click(screen.getByRole("button", { name: "Upload" }))
    expect(screen.getByText("Choose an item and a file.")).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.length).toBe(callsBefore)
  })

  it("officer verifies a Received item", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, {
      ...DETAIL,
      documents: [
        { itemId: "gov-id", label: "Government ID", status: "Received", downloadable: true, remindedAt: null },
        { itemId: "income-proof", label: "Payslip", status: "Missing", downloadable: false, remindedAt: null },
      ],
    })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Verify" })).toBeInTheDocument())

    mockFetchOnce(200, {
      ok: true,
      checklist: [
        { itemId: "gov-id", label: "Government ID", status: "Verified", downloadable: true, remindedAt: null },
        { itemId: "income-proof", label: "Payslip", status: "Missing", downloadable: false, remindedAt: null },
      ],
    })
    mockFetchOnce(200, {
      ...DETAIL,
      documents: [
        { itemId: "gov-id", label: "Government ID", status: "Verified", downloadable: true, remindedAt: null },
        { itemId: "income-proof", label: "Payslip", status: "Missing", downloadable: false, remindedAt: null },
      ],
    })
    await userEvent.click(screen.getByRole("button", { name: "Verify" }))
    await waitFor(() => expect(screen.queryByRole("button", { name: "Verify" })).not.toBeInTheDocument())
  })

  it("a non-officer sees the checklist read-only, with no upload or verify controls", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, {
      ...DETAIL,
      documents: [
        { itemId: "gov-id", label: "Government ID", status: "Received", downloadable: true, remindedAt: null },
        { itemId: "income-proof", label: "Payslip", status: "Missing", downloadable: false, remindedAt: null },
      ],
    })
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Government ID")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Upload" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Verify" })).not.toBeInTheDocument()
  })
})

const BANK_STATEMENT_PENDING_DETAIL = {
  ...DETAIL,
  stage: "Info requested",
  infoRequestItems: ["ri1"],
  infoRequestMessage: "Please upload your bank statements.",
}

describe("bank statement analysis", () => {
  it("shows the upload form to an officer while a bank statement is pending", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, BANK_STATEMENT_PENDING_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Bank statement analysis")).toBeInTheDocument())
    expect(screen.getByRole("button", { name: "Upload and analyze" })).toBeInTheDocument()
  })

  it("uploads a bank statement and renders the analysis without navigating away", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, BANK_STATEMENT_PENDING_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Upload and analyze" })).toBeInTheDocument())

    await userEvent.selectOptions(screen.getByLabelText("Bank statement file"), "ok")
    mockFetchOnce(200, {
      ok: true,
      analysis: {
        estimatedMonthlySalaryCredit: 6_256_000,
        monthsOfCoverage: 3,
        recurringObligations: 787_500,
        averageDailyBalance: 2_502_400,
        returnedItemsCount: 0,
        recommendedAmount: 15_000_000,
      },
    })
    mockFetchOnce(200, {
      ...BANK_STATEMENT_PENDING_DETAIL,
      bankStatementAnalysis: {
        estimatedMonthlySalaryCredit: 6_256_000,
        monthsOfCoverage: 3,
        recurringObligations: 787_500,
        averageDailyBalance: 2_502_400,
        returnedItemsCount: 0,
        recommendedAmount: 15_000_000,
      },
    })
    await userEvent.click(screen.getByRole("button", { name: "Upload and analyze" }))
    await waitFor(() => expect(screen.getByText(/Months of coverage: 3/)).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Upload and analyze" })).not.toBeInTheDocument()
  })

  it("shows a distinct error for a refused upload, without losing the form", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, BANK_STATEMENT_PENDING_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Upload and analyze" })).toBeInTheDocument())

    await userEvent.selectOptions(screen.getByLabelText("Bank statement file"), "type")
    mockFetchOnce(200, { ok: false, error: "Upload a PDF, JPG, or PNG file." })
    await userEvent.click(screen.getByRole("button", { name: "Upload and analyze" }))
    await waitFor(() => expect(screen.getByText("Upload a PDF, JPG, or PNG file.")).toBeInTheDocument())
    expect(screen.getByRole("button", { name: "Upload and analyze" })).toBeInTheDocument()
  })

  it("does not show the upload action to a non-officer", async () => {
    setup("approver", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, BANK_STATEMENT_PENDING_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Bank statement analysis")).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Upload and analyze" })).not.toBeInTheDocument()
  })

  it("shows nothing extra when no bank statement is pending and none has been analyzed", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Application app-1")).toBeInTheDocument())
    expect(screen.queryByText("Bank statement analysis")).not.toBeInTheDocument()
  })
})

const BORROWER_PROFILE_DETAIL = {
  ...DETAIL,
  borrowerProfile: {
    bureauScore: 650,
    tradeLines: 1,
    utilisationPct: 0,
    delinquencies: 0,
    depositBalance: 5_000_000,
    monthlyInflows: 3_000_000,
    existingLoans: 0,
    governmentIdMasked: "•••• •••• 1234",
  },
}

describe("bureau and relationship", () => {
  it("shows the borrower's bureau score, trade lines, utilisation, delinquencies, deposit balance, monthly inflows, and existing-loans count", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, BORROWER_PROFILE_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Bureau & relationship")).toBeInTheDocument())
    expect(screen.getByText(/Bureau score: 650/)).toBeInTheDocument()
    expect(screen.getByText(/Trade lines: 1/)).toBeInTheDocument()
    expect(screen.getByText(/Utilisation: 0%/)).toBeInTheDocument()
    expect(screen.getByText(/Delinquencies: 0/)).toBeInTheDocument()
    expect(screen.getByText(/Deposit balance: /)).toBeInTheDocument()
    expect(screen.getByText(/Monthly inflows: /)).toBeInTheDocument()
    expect(screen.getByText(/Existing loans: 0/)).toBeInTheDocument()
  })

  it("shows nothing extra when there is no borrower profile", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText("Application app-1")).toBeInTheDocument())
    expect(screen.queryByText("Bureau & relationship")).not.toBeInTheDocument()
  })

  it("shows the government ID masked by default, with a Reveal action", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, BORROWER_PROFILE_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByText(/Government ID: •••• •••• 1234/)).toBeInTheDocument())
    expect(screen.getByRole("button", { name: "Reveal" })).toBeInTheDocument()
  })

  it("shows the real, unmasked value for the rest of the page view after selecting Reveal", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, BORROWER_PROFILE_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Reveal" })).toBeInTheDocument())

    mockFetchOnce(200, { governmentId: "1234-5678-9012" })
    await userEvent.click(screen.getByRole("button", { name: "Reveal" }))
    await waitFor(() => expect(screen.getByText(/Government ID: 1234-5678-9012/)).toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Reveal" })).not.toBeInTheDocument()
  })

  it("shows an inline error without crashing the page when a reveal fails", async () => {
    setup("officer", "/live-applications/app-1", "", { id: "app-1" })
    mockFetchOnce(200, BORROWER_PROFILE_DETAIL)
    renderWithToasts(<LiveApplicationDetailPage />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Reveal" })).toBeInTheDocument())

    mockFetchOnce(500, {})
    await userEvent.click(screen.getByRole("button", { name: "Reveal" }))
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
    expect(screen.getByText(/Government ID: •••• •••• 1234/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Reveal" })).toBeInTheDocument()
  })
})

const SIGNING_QUEUE_ITEM = {
  id: "app-1",
  borrowerName: "Juan Dela Cruz",
  productCode: "PL",
  amount: 10_000_000,
  tenor: 12,
  documents: [
    { itemId: "loan-agreement", label: "Loan agreement", status: "Sent for signature", downloadable: true, remindedAt: null },
    { itemId: "promissory-note", label: "Promissory note", status: "Sent for signature", downloadable: true, remindedAt: null },
  ],
}

describe("real documents and signing status screen", () => {
  it("renders real rows from apps/api, one per document still awaiting a signature", async () => {
    setup("ops", "/signing")
    mockFetchOnce(200, [SIGNING_QUEUE_ITEM])
    renderWithToasts(<SigningPage />)
    await waitFor(() => expect(screen.getAllByText("Juan Dela Cruz").length).toBeGreaterThan(0))
    expect(screen.getAllByText("Sent · awaiting signature")).toHaveLength(2)
    expect(screen.getByText("Loan agreement")).toBeInTheDocument()
    expect(screen.getByText("Promissory note")).toBeInTheDocument()
    expect(screen.getAllByText("Never")).toHaveLength(2)
  })

  it("shows an empty state when nothing is awaiting a signature", async () => {
    setup("ops", "/signing")
    mockFetchOnce(200, [])
    renderWithToasts(<SigningPage />)
    await waitFor(() => expect(screen.getByText("No documents awaiting a signature")).toBeInTheDocument())
  })

  it("shows a distinct error when the service is unreachable", async () => {
    setup("ops", "/signing")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderWithToasts(<SigningPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })

  it("resends a signature request and records the follow-up", async () => {
    setup("ops", "/signing")
    mockFetchOnce(200, [SIGNING_QUEUE_ITEM])
    renderWithToasts(<SigningPage />)
    await waitFor(() => expect(screen.getAllByText("Juan Dela Cruz").length).toBeGreaterThan(0))

    mockFetchOnce(200, { ok: true, remindedAt: "2026-11-29T10:00:00.000Z" })
    mockFetchOnce(200, [
      { ...SIGNING_QUEUE_ITEM, documents: [{ ...SIGNING_QUEUE_ITEM.documents[0], remindedAt: "2026-11-29T10:00:00.000Z" }, SIGNING_QUEUE_ITEM.documents[1]] },
    ])
    await userEvent.click(screen.getAllByRole("button", { name: "Resend signature request" })[0]!)
    await waitFor(() => expect(screen.getAllByText("Never")).toHaveLength(1))
    const [url, init] = vi.mocked(fetch).mock.calls.at(-2) as [string, RequestInit]
    expect(url).toContain("/applications/app-1/documents/loan-agreement/resend")
    expect(init.method).toBe("PATCH")
  })

  it("disables the resend action for the read-only compliance role", async () => {
    setup("compliance", "/signing")
    mockFetchOnce(200, [SIGNING_QUEUE_ITEM])
    renderWithToasts(<SigningPage />)
    await waitFor(() => expect(screen.getAllByText("Juan Dela Cruz").length).toBeGreaterThan(0))
    for (const btn of screen.getAllByRole("button", { name: "Resend signature request" })) {
      expect(btn).toBeDisabled()
    }
  })
})
