import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import ConsentPage from "@/app/(console)/compliance/consent/page"
import { allowed } from "@/lib/access"

import { renderWithToasts, setup } from "./helpers"

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

const RECORDS = [
  { id: "c1", kind: "credit_check", termsVersion: "v3.2", capturedAt: "2026-11-29T00:00:00.000Z", channel: "digital", applicationId: "app-1", productCode: "PL", borrowerId: "b1", borrowerEmail: "borrower-one@email.com" },
  { id: "c2", kind: "terms", termsVersion: "v3.2", capturedAt: "2026-11-29T00:01:00.000Z", channel: "branch", applicationId: "app-2", productCode: "SL", borrowerId: "b2", borrowerEmail: "borrower-two@email.com" },
]

describe("real consent records screen", () => {
  it("is reachable only by compliance - every other role is refused", () => {
    expect(allowed("compliance", "consent")).toBe(true)
    for (const role of ["branch", "officer", "approver", "ops", "opssup", "risk"] as const) {
      expect(allowed(role, "consent")).toBe(false)
    }
  })

  it("renders real consent records read from apps/api", async () => {
    setup("compliance", "/compliance/consent")
    mockFetchOnce(200, RECORDS)
    renderWithToasts(<ConsentPage />)
    await waitFor(() => expect(screen.getByText("borrower-one@email.com")).toBeInTheDocument())
    expect(screen.getByText("borrower-two@email.com")).toBeInTheDocument()
    expect(screen.getByText("app-1")).toBeInTheDocument()
  })

  it("filters by consent kind", async () => {
    setup("compliance", "/compliance/consent")
    mockFetchOnce(200, RECORDS)
    renderWithToasts(<ConsentPage />)
    await waitFor(() => expect(screen.getByText("borrower-one@email.com")).toBeInTheDocument())

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Consent type" }), "Terms and conditions")
    expect(screen.queryByText("borrower-one@email.com")).not.toBeInTheDocument()
    expect(screen.getByText("borrower-two@email.com")).toBeInTheDocument()
  })

  it("filters by channel", async () => {
    setup("compliance", "/compliance/consent")
    mockFetchOnce(200, RECORDS)
    renderWithToasts(<ConsentPage />)
    await waitFor(() => expect(screen.getByText("borrower-one@email.com")).toBeInTheDocument())

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Channel" }), "Branch")
    expect(screen.queryByText("borrower-one@email.com")).not.toBeInTheDocument()
    expect(screen.getByText("borrower-two@email.com")).toBeInTheDocument()
  })

  it("searches by borrower email", async () => {
    setup("compliance", "/compliance/consent")
    mockFetchOnce(200, RECORDS)
    renderWithToasts(<ConsentPage />)
    await waitFor(() => expect(screen.getByText("borrower-one@email.com")).toBeInTheDocument())

    await userEvent.type(screen.getByPlaceholderText("Search borrower email or application id"), "borrower-two")
    expect(screen.queryByText("borrower-one@email.com")).not.toBeInTheDocument()
    expect(screen.getByText("borrower-two@email.com")).toBeInTheDocument()
  })

  it("shows a distinct error when the endpoint fails", async () => {
    setup("compliance", "/compliance/consent")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderWithToasts(<ConsentPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })

  it("shows empty-state copy when there are no consent records", async () => {
    setup("compliance", "/compliance/consent")
    mockFetchOnce(200, [])
    renderWithToasts(<ConsentPage />)
    await waitFor(() => expect(screen.getByText("No consent records")).toBeInTheDocument())
  })
})
