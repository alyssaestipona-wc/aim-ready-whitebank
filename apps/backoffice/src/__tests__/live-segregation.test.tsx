import { screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import LiveSegregationPage from "@/app/(console)/live-segregation/page"

import { renderWithToasts, setup } from "./helpers"

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

const RESPONSE = {
  blockedAttempts: [
    { applicationId: "app-1", actorId: "officer-1", actorEmail: "officer@kalinawbank.ph", at: "2026-11-29T00:00:00.000Z" },
  ],
  cleanPairs: [
    { applicationId: "app-2", recommendedBy: "officer-2", decidedBy: "approver-1", outcome: "Offer", decidedAt: "2026-11-29T01:00:00.000Z" },
  ],
}

describe("real segregation of duties screen", () => {
  it("renders real blocked attempts and clean pairs", async () => {
    setup("compliance", "/live-segregation")
    mockFetchOnce(200, RESPONSE)
    renderWithToasts(<LiveSegregationPage />)
    await waitFor(() => expect(screen.getByText("app-1")).toBeInTheDocument())
    expect(screen.getByText("officer@kalinawbank.ph")).toBeInTheDocument()
    expect(screen.getByText("app-2")).toBeInTheDocument()
    expect(screen.getByText("officer-2")).toBeInTheDocument()
  })

  it("shows a distinct error when the endpoint fails", async () => {
    setup("compliance", "/live-segregation")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderWithToasts(<LiveSegregationPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })

  it("shows empty-state copy when there is no activity", async () => {
    setup("compliance", "/live-segregation")
    mockFetchOnce(200, { blockedAttempts: [], cleanPairs: [] })
    renderWithToasts(<LiveSegregationPage />)
    await waitFor(() => expect(screen.getByText("No blocked attempts.")).toBeInTheDocument())
    expect(screen.getByText("No decided applications yet.")).toBeInTheDocument()
  })
})
