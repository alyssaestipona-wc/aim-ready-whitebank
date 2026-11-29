"use client"

import { Button, Card, ListView, PageHeader, Tabs, TabsList, TabsTrigger, useToast, type ListColumn, type ListFilterDef } from "@aim-ready/ui"
import { formatPeso } from "@aim-ready/core"
import type { QueueCounts, StaffApplicationListItem } from "@aim-ready/contracts"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Kpi, KpiGrid, SlaCell } from "@/components/bits"
import { useSessionRole } from "@/mock"
import { getQueueCounts, listApplications, pickApplication } from "@/mock/actions/applications"

type Tab = "mine" | "team" | "unassigned"

const STAGE_FILTER: ListFilterDef<StaffApplicationListItem> = {
  key: "stage",
  label: "Stage",
  options: [
    ["Review", "Review"],
    ["Info requested", "Info requested"],
    ["Approval", "Approval"],
    ["Offer", "Offer"],
    ["Declined", "Declined"],
    ["Disbursed", "Disbursed"],
    ["Withdrawn", "Withdrawn"],
  ],
  test: (item, value) => item.stage === value,
}

const PRODUCT_FILTER: ListFilterDef<StaffApplicationListItem> = {
  key: "product",
  label: "Product",
  options: [
    ["PL", "Personal loan"],
    ["SL", "Salary loan"],
  ],
  test: (item, value) => item.productCode === value,
}

/**
 * WF-1's real work-queues screen: My queue / Team queue / Unassigned tabs
 * and KPI tiles, all backed by apps/api (real-application-intake), plus a
 * Pick action on the Unassigned tab for the officer role. This is the
 * `branch`/`officer` landing screen (see `LANDING` in `lib/access.ts`) -
 * the original simulated `/queues` screen it replaced read from the
 * in-memory mock engine and has been retired. Distinct from `/applications`,
 * the separate simulated "All applications" flat list.
 */
export default function LiveApplicationsPage() {
  const router = useRouter()
  const role = useSessionRole()
  const toast = useToast()
  const [tab, setTab] = React.useState<Tab>("mine")
  // Tagged with the tab it was fetched for, so switching tabs shows
  // "Loading…" (rather than a stale previous tab's rows) without ever
  // calling setState synchronously inside the effect below - load()'s own
  // setState calls all happen after its await, the same pattern the
  // sibling detail page's fetch effect already uses.
  const [items, setItems] = React.useState<{ forTab: Tab; data: StaffApplicationListItem[] } | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [picking, setPicking] = React.useState<string | null>(null)
  const [counts, setCounts] = React.useState<QueueCounts | null>(null)
  // Bumped on every fetch kicked off (tab switch or a pick's refetch), so a
  // response that resolves after a newer request has started is dropped
  // instead of clobbering fresher (or differently-tabbed) state - plain
  // `forTab` tagging alone only hides a stale response under the wrong tab
  // name, it doesn't stop a late one from overwriting a fresher result for
  // the same tab.
  const requestIdRef = React.useRef(0)

  const applyListResult = React.useCallback(
    (which: Tab, requestId: number, res: Awaited<ReturnType<typeof listApplications>>) => {
      if (requestId !== requestIdRef.current) return
      if (res.ok) {
        setItems({ forTab: which, data: res.data })
        setError(null)
      } else {
        setError(res.error)
      }
    },
    [],
  )

  React.useEffect(() => {
    const requestId = ++requestIdRef.current
    listApplications({ queue: tab }).then((res) => applyListResult(tab, requestId, res))
  }, [tab, applyListResult])

  React.useEffect(() => {
    getQueueCounts().then((res) => {
      if (res.ok) setCounts(res.data)
    })
  }, [])

  async function load(which: Tab) {
    const requestId = ++requestIdRef.current
    const res = await listApplications({ queue: which })
    applyListResult(which, requestId, res)
    getQueueCounts().then((r) => {
      if (r.ok) setCounts(r.data)
    })
  }

  const displayItems = items && items.forTab === tab ? items.data : null

  async function pick(id: string) {
    setPicking(id)
    const res = await pickApplication(id)
    setPicking(null)
    if (!res.ok) {
      toast(res.error, "bad")
      return
    }
    toast("Picked — moved to your queue")
    await load(tab)
  }

  const canPick = role === "officer"

  const columns: ListColumn<StaffApplicationListItem>[] = [
    { header: "ID", cell: (a) => <small>{a.id}</small> },
    { header: "Applicant", cell: (a) => a.applicantName },
    { header: "Product", cell: (a) => a.productCode },
    { header: "Amount", cell: (a) => formatPeso(a.amount) },
    { header: "Tenor", cell: (a) => `${a.tenor} mo` },
    { header: "Stage", cell: (a) => a.stage },
    { header: "Outcome", cell: (a) => a.outcome },
    { header: "Grade", cell: (a) => a.grade ?? "—" },
    { header: "Top reason", cell: (a) => a.referralReason || "—" },
    { header: "SLA", cell: (a) => <SlaCell hours={a.slaHoursLeft} /> },
    ...(tab === "unassigned" && canPick
      ? [
          {
            header: "",
            cell: (a: StaffApplicationListItem) => (
              <Button
                size="sm"
                disabled={picking === a.id}
                onClick={(e) => {
                  e.stopPropagation()
                  void pick(a.id)
                }}
              >
                Pick
              </Button>
            ),
          },
        ]
      : []),
  ]

  return (
    <>
      <PageHeader
        eyebrow="My work"
        title="Work queues"
        description="Applications submitted through the real borrower channel, scoped to your role, with their decision outcome."
      />
      {counts && (
        <KpiGrid>
          <Kpi label="In my queue" value={counts.mine} />
          <Kpi label="Team queue" value={counts.team} />
          <Kpi label="Past SLA" value={counts.pastSla} sub="in the team queue" />
          <Kpi label="Bank-wide open" value={counts.bankWideOpen} sub="all products and channels" />
        </KpiGrid>
      )}
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList>
          <TabsTrigger value="mine">My queue</TabsTrigger>
          <TabsTrigger value="team">Team queue</TabsTrigger>
          <TabsTrigger value="unassigned">Unassigned</TabsTrigger>
        </TabsList>
      </Tabs>
      <Card>
        {error ? (
          <p role="alert">{error}</p>
        ) : displayItems === null ? (
          <p>Loading…</p>
        ) : (
          <ListView
            key={tab}
            label="Work queue"
            items={displayItems}
            filters={[STAGE_FILTER, PRODUCT_FILTER]}
            searchPlaceholder="Search name, case ID or reason"
            searchText={(a) => `${a.applicantName} ${a.id} ${a.referralReason}`}
            columns={columns}
            rowKey={(a) => a.id}
            onRowActivate={(a) => router.push(`/live-applications/${a.id}`)}
            emptyMessage="Queue is clear"
          />
        )}
      </Card>
    </>
  )
}
