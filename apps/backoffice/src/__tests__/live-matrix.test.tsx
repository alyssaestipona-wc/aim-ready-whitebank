import { screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import LiveMatrixPage from "@/app/(console)/live-matrix/page"

import { renderWithToasts, setup } from "./helpers"

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

describe("real delegated authority", () => {
  it("renders the real amount limit and allowed grades", async () => {
    setup("approver", "/live-matrix")
    mockFetchOnce(200, { approverAmountLimit: 100_000_000, approverGrades: ["A", "B", "C"] })
    renderWithToasts(<LiveMatrixPage />)
    await waitFor(() => expect(screen.getByText("₱1,000,000")).toBeInTheDocument())
    expect(screen.getByText("A, B, C")).toBeInTheDocument()
  })

  it("requests the real approval-authority endpoint", async () => {
    setup("approver", "/live-matrix")
    mockFetchOnce(200, { approverAmountLimit: 100_000_000, approverGrades: ["A", "B", "C"] })
    renderWithToasts(<LiveMatrixPage />)
    await waitFor(() => expect(screen.getByText("₱1,000,000")).toBeInTheDocument())
    const [url] = vi.mocked(fetch).mock.calls[0] as [string]
    expect(url).toContain("/tenant-config/approval-authority")
  })

  it("shows a distinct error when the endpoint fails", async () => {
    setup("approver", "/live-matrix")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderWithToasts(<LiveMatrixPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })
})
