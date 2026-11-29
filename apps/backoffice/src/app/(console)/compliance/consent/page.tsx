"use client"

import { Card, ListView, PageHeader, type ListFilterDef } from "@aim-ready/ui"
import type { ConsentRecord } from "@aim-ready/contracts"
import { useRouter } from "next/navigation"
import * as React from "react"

import { getConsentRecords } from "@/mock/actions/applications"

const KIND_LABEL: Record<ConsentRecord["kind"], string> = {
  credit_check: "Credit bureau check",
  data_processing: "Data processing",
  terms: "Terms and conditions",
}

const CHANNEL_LABEL: Record<ConsentRecord["channel"], string> = {
  digital: "Digital",
  branch: "Branch",
}

/**
 * CMP-2's real "every consent in one place" screen - reads from
 * `GET /applications/consent-records` (apps/api), compliance-only, instead
 * of the mock store. Filter and search are client-side over the one fetched
 * list, same convention `live-applications/page.tsx` already uses despite
 * its own endpoint also accepting a server-side `stage` filter - the
 * endpoint's `kind`/`search` query params exist for other callers, not this
 * screen. This is consistent with every other real tenant-wide compliance
 * read in this codebase (segregation-of-duties, audit log) already sending
 * the full tenant scope to an already-role-gated compliance session.
 */
export default function ConsentPage() {
  const router = useRouter()
  const [state, setState] = React.useState<
    { ok: true; data: ConsentRecord[] } | { ok: false; error: string } | null
  >(null)
  const requestIdRef = React.useRef(0)

  React.useEffect(() => {
    const requestId = ++requestIdRef.current
    getConsentRecords().then((res) => {
      if (requestId !== requestIdRef.current) return
      setState(res)
    })
  }, [])

  if (state === null) {
    return (
      <>
        <PageHeader eyebrow="Compliance" title="Consent records" description="Every consent captured for real, with its terms version and time of capture." />
        <p>Loading…</p>
      </>
    )
  }
  if (!state.ok) {
    return (
      <>
        <PageHeader eyebrow="Compliance" title="Consent records" description="Every consent captured for real, with its terms version and time of capture." />
        <p role="alert">{state.error}</p>
      </>
    )
  }

  const records = state.data
  const kinds = [...new Set(records.map((r) => r.kind))].map((k) => [k, KIND_LABEL[k]] as const)
  const channels = [...new Set(records.map((r) => r.channel))].map((c) => [c, CHANNEL_LABEL[c]] as const)
  const filters: ListFilterDef<ConsentRecord>[] = [
    { key: "kind", label: "Consent type", options: kinds, test: (r, v) => r.kind === v },
    { key: "channel", label: "Channel", options: channels, test: (r, v) => r.channel === v },
  ]

  return (
    <>
      <PageHeader eyebrow="Compliance" title="Consent records" description="Every consent captured for real, with its terms version and time of capture." />
      <Card>
        <ListView
          label="Consent records"
          items={records}
          filters={filters}
          searchPlaceholder="Search borrower email or application id"
          searchText={(r) => `${r.borrowerEmail} ${r.applicationId}`}
          rowKey={(r) => r.id}
          onRowActivate={(r) => router.push(`/live-applications/${r.applicationId}`)}
          emptyMessage="No consent records"
          columns={[
            { header: "Borrower", cell: (r) => r.borrowerEmail },
            { header: "Case", cell: (r) => <span className="mono">{r.applicationId}</span> },
            { header: "Consent", cell: (r) => KIND_LABEL[r.kind] },
            { header: "Channel", cell: (r) => CHANNEL_LABEL[r.channel] },
            { header: "Terms", cell: (r) => r.termsVersion },
            { header: "Captured", cell: (r) => <span className="mono">{r.capturedAt}</span> },
          ]}
        />
      </Card>
    </>
  )
}
