"use client"

import { Card, ListView, PageHeader, type ListFilterDef } from "@aim-ready/ui"
import type { AuditLogListItem } from "@aim-ready/contracts"
import { useRouter } from "next/navigation"
import * as React from "react"

import { getAuditLog } from "@/mock/actions/audit-log"

/** Known real `action` values this codebase's own `AuditLogService.record()` callers use - see apps/api/src/audit-log/README-equivalent doc comments on each call site. Anything else falls back to a humanized form of the raw action string, so a new action type never renders as a blank or broken label. */
const ACTION_LABEL: Record<string, string> = {
  government_id_revealed: "Revealed government ID",
  government_id_reveal_refused: "Government ID reveal refused",
  booking_submitted: "Booking submitted",
  booking_checked: "Booking checked",
  booking_check_failed: "Booking check failed",
  branch_application_submitted: "Branch-assisted application submitted",
  self_approval_blocked: "Self-approval blocked",
  self_check_blocked: "Self-check blocked",
  signature_request_resent: "Signature request resent",
  permission_denied: "Permission denied",
}

function humanize(action: string): string {
  return ACTION_LABEL[action] ?? action.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())
}

function caseIdOf(detail: Record<string, unknown>): string | null {
  const id = detail.applicationId
  return typeof id === "string" ? id : null
}

/**
 * CMP-1's real audit log screen - reads from `GET /audit-log` (apps/api),
 * compliance-only, instead of the simulated `@/mock` store's `s.audit`
 * array. Filter and search are client-side over the one fetched list, same
 * convention `compliance/consent/page.tsx` (CMP-2) already uses.
 */
export default function AuditLogPage() {
  const router = useRouter()
  const [state, setState] = React.useState<
    { ok: true; data: AuditLogListItem[] } | { ok: false; error: string } | null
  >(null)
  const requestIdRef = React.useRef(0)

  React.useEffect(() => {
    const requestId = ++requestIdRef.current
    getAuditLog().then((res) => {
      if (requestId !== requestIdRef.current) return
      setState(res)
    })
  }, [])

  const description = "Every real action recorded by apps/api. Entries can’t be edited or deleted, and stay complete under any filter."

  if (state === null) {
    return (
      <>
        <PageHeader eyebrow="Compliance" title="Audit log" description={description} />
        <p>Loading…</p>
      </>
    )
  }
  if (!state.ok) {
    return (
      <>
        <PageHeader eyebrow="Compliance" title="Audit log" description={description} />
        <p role="alert">{state.error}</p>
      </>
    )
  }

  const entries = state.data
  const roles = [...new Set(entries.map((e) => e.actorRole))].sort().map((r) => [r, r] as const)
  const actions = [...new Set(entries.map((e) => e.action))].sort().map((a) => [a, humanize(a)] as const)
  const filters: ListFilterDef<AuditLogListItem>[] = [
    { key: "role", label: "Role", options: roles, test: (e, v) => e.actorRole === v },
    { key: "action", label: "Action", options: actions, test: (e, v) => e.action === v },
  ]

  return (
    <>
      <PageHeader eyebrow="Compliance" title="Audit log" description={description} />
      <Card>
        <ListView
          label="Audit log"
          items={entries}
          filters={filters}
          searchPlaceholder="Search person, action or case ID"
          searchText={(e) => `${e.actorEmail} ${humanize(e.action)} ${caseIdOf(e.detail) ?? ""}`}
          rowKey={(e) => e.id}
          onRowActivate={(e) => {
            const caseId = caseIdOf(e.detail)
            if (caseId) router.push(`/live-applications/${caseId}`)
          }}
          emptyMessage="No entries"
          columns={[
            { header: "When", cell: (e) => <span className="mono">{e.createdAt}</span> },
            { header: "Who", cell: (e) => <b className="font-semibold text-strong">{e.actorEmail}</b> },
            { header: "Role", cell: (e) => <small className="text-muted-foreground">{e.actorRole}</small> },
            { header: "Action", cell: (e) => humanize(e.action) },
            { header: "Case", cell: (e) => <span className="mono">{caseIdOf(e.detail) ?? "—"}</span> },
          ]}
        />
      </Card>
    </>
  )
}
