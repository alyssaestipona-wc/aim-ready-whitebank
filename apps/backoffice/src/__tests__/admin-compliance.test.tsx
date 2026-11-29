import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import AmlPage from "@/app/(console)/compliance/aml/page"
import AuditLogPage from "@/app/(console)/compliance/audit/page"
import GovernancePage from "@/app/(console)/compliance/governance/page"
import RelatedPartyPage from "@/app/(console)/compliance/related/page"
import { allowed } from "@/lib/access"
import { getState } from "@/mock"

import { renderWithToasts, setup } from "./helpers"

const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1)

function mockFetchOnce(status: number, body: unknown) {
  vi.mocked(fetch).mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  )
}

const AUDIT_ENTRIES = [
  { id: "a1", action: "government_id_revealed", actorId: "u1", actorEmail: "loanofficer@kalinawbank.ph", actorRole: "officer", reason: "wf4_reveal", detail: { applicationId: "app-1" }, createdAt: "2026-11-29T00:00:00.000Z" },
  { id: "a2", action: "booking_submitted", actorId: "u2", actorEmail: "loanops@kalinawbank.ph", actorRole: "ops", reason: "maker_checker_booking", detail: { applicationId: "app-2" }, createdAt: "2026-11-29T00:01:00.000Z" },
]

describe("compliance views", () => {
  it("real audit log reachable only by compliance", () => {
    expect(allowed("compliance", "audit")).toBe(true)
    for (const role of ["branch", "officer", "approver", "ops", "opssup", "risk"] as const) {
      expect(allowed(role, "audit")).toBe(false)
    }
  })

  it("renders real audit entries read from apps/api", async () => {
    setup("compliance", "/compliance/audit")
    mockFetchOnce(200, AUDIT_ENTRIES)
    renderWithToasts(<AuditLogPage />)
    await waitFor(() => expect(screen.getByText("loanofficer@kalinawbank.ph")).toBeInTheDocument())
    const table = screen.getByRole("table")
    expect(within(table).getByText("loanops@kalinawbank.ph")).toBeInTheDocument()
    expect(within(table).getByText("Revealed government ID")).toBeInTheDocument()
    expect(within(table).getByText("app-1")).toBeInTheDocument()
  })

  it("audit log filters by role", async () => {
    setup("compliance", "/compliance/audit")
    mockFetchOnce(200, AUDIT_ENTRIES)
    renderWithToasts(<AuditLogPage />)
    await waitFor(() => expect(screen.getByText("loanofficer@kalinawbank.ph")).toBeInTheDocument())
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Role" }), "officer")
    expect(screen.getByText("loanofficer@kalinawbank.ph")).toBeInTheDocument()
    expect(screen.queryByText("loanops@kalinawbank.ph")).not.toBeInTheDocument()
  })

  it("audit log filters by action", async () => {
    setup("compliance", "/compliance/audit")
    mockFetchOnce(200, AUDIT_ENTRIES)
    renderWithToasts(<AuditLogPage />)
    await waitFor(() => expect(screen.getByText("loanofficer@kalinawbank.ph")).toBeInTheDocument())
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Action" }), "booking_submitted")
    expect(screen.getByText("loanops@kalinawbank.ph")).toBeInTheDocument()
    expect(screen.queryByText("loanofficer@kalinawbank.ph")).not.toBeInTheDocument()
  })

  it("shows a distinct error when the audit log endpoint fails", async () => {
    setup("compliance", "/compliance/audit")
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"))
    renderWithToasts(<AuditLogPage />)
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument())
  })

  it("AML export changes status and is audited", async () => {
    setup("compliance", "/compliance/aml")
    renderWithToasts(<AmlPage />)
    const btns = screen.getAllByRole("button", { name: "Mark reviewed and export" })
    expect(btns).toHaveLength(4)
    await userEvent.click(btns[0]!)
    expect(getState().amlCases[0]?.status).toBe("Exported to AML system")
    expect(getState().apps.find((a) => a.id === "APP-2050")?.aml).toBe("Exported to AML system")
    expect(getState().audit[0]).toMatchObject({ who: "Nina Torres", what: "AML escalation for Arturo Santos reviewed and exported to the bank’s AML system", target: "APP-2050" })
    expect(screen.getAllByRole("button", { name: "Mark reviewed and export" })).toHaveLength(3)
  })

  it("related-party and governance render paginated lists", () => {
    setup("compliance", "/compliance/related")
    const r = renderWithToasts(<RelatedPartyPage />)
    expect(rows()).toHaveLength(10)
    r.unmount()
    renderWithToasts(<GovernancePage />)
    expect(screen.getByText("Findings")).toBeInTheDocument()
  })

  it("governance is visible to risk and compliance", () => {
    expect(allowed("risk", "governance")).toBe(true)
    expect(allowed("compliance", "governance")).toBe(true)
  })
})
