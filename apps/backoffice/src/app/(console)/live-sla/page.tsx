"use client"

import { Badge, Card, ListView, PageHeader, type ListColumn } from "@aim-ready/ui"
import { formatPeso } from "@aim-ready/core"
import type { StaffApplicationListItem } from "@aim-ready/contracts"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Kpi, KpiGrid } from "@/components/bits"
import { listApplications } from "@/mock/actions/applications"

const CLOSED_STAGES = new Set(["Declined", "Disbursed", "Withdrawn"])

/** Matches the simulated console's own breach (<0) and warning (<=2h) thresholds. */
function SlaCell({ hours }: { hours: number | null }) {
  if (hours === null) return <span>—</span>
  if (hours < 0) return <Badge variant="bad">{hours}h (breached)</Badge>
  if (hours <= 2) return <Badge variant="warn">{hours}h left</Badge>
  return <span>{hours}h left</span>
}

/**
 * Real, open applications from apps/api - soonest due first, with real
 * breach/at-risk/on-track KPI tiles - distinct from the simulated `/sla`
 * (mock store, hardcoded escalation copy) and the real `/live-applications`
 * (My/Team/Unassigned queues, not this soonest-due view).
 */
export default function LiveSlaPage() {
  const router = useRouter()
  const [items, setItems] = React.useState<StaffApplicationListItem[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  // Dropped if a newer fetch has already started, matching every other real
  // list screen's own stale-response guard.
  const requestIdRef = React.useRef(0)

  React.useEffect(() => {
    const requestId = ++requestIdRef.current
    listApplications({}).then((res) => {
      if (requestId !== requestIdRef.current) return
      if (res.ok) {
        setItems(res.data)
        setError(null)
      } else {
        setError(res.error)
      }
    })
  }, [])

  const open = React.useMemo(
    () =>
      (items ?? [])
        .filter((a) => !CLOSED_STAGES.has(a.stage))
        .sort((a, b) => (a.slaHoursLeft ?? Infinity) - (b.slaHoursLeft ?? Infinity)),
    [items],
  )
  const breached = open.filter((a) => a.slaHoursLeft !== null && a.slaHoursLeft < 0).length
  const dueSoon = open.filter((a) => a.slaHoursLeft !== null && a.slaHoursLeft >= 0 && a.slaHoursLeft <= 2).length
  const onTrack = open.length - breached - dueSoon

  const columns: ListColumn<StaffApplicationListItem>[] = [
    { header: "ID", cell: (a) => <small>{a.id}</small> },
    { header: "Product", cell: (a) => a.productCode },
    { header: "Amount", cell: (a) => formatPeso(a.amount) },
    { header: "Tenor", cell: (a) => `${a.tenor} mo` },
    { header: "Stage", cell: (a) => a.stage },
    { header: "Grade", cell: (a) => a.grade ?? "—" },
    { header: "SLA", cell: (a) => <SlaCell hours={a.slaHoursLeft} /> },
  ]

  return (
    <>
      <PageHeader
        eyebrow="My work"
        title="SLA watch"
        description="Every real open case, soonest due first."
      />
      <KpiGrid cols={3}>
        <Kpi label="Breached" value={breached} />
        <Kpi label="Due within 2 hours" value={dueSoon} />
        <Kpi label="On track" value={onTrack} />
      </KpiGrid>
      <Card>
        {error ? (
          <p role="alert">{error}</p>
        ) : items === null ? (
          <p>Loading…</p>
        ) : (
          <ListView
            label="SLA watch"
            items={open}
            filters={[]}
            searchPlaceholder="Search application ID"
            searchText={(a) => a.id}
            columns={columns}
            rowKey={(a) => a.id}
            onRowActivate={(a) => router.push(`/live-applications/${a.id}`)}
            emptyMessage="No open cases"
          />
        )}
      </Card>
    </>
  )
}
