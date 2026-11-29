"use client"

import { Button, Card, ListView, PageHeader, useToast, type ListColumn } from "@aim-ready/ui"
import { formatPeso } from "@aim-ready/core"
import type { StaffApplicationListItem } from "@aim-ready/contracts"
import * as React from "react"

import { useSessionRole } from "@/mock"
import { checkBooking, listApplications, submitBooking } from "@/mock/actions/applications"

/**
 * Real maker-checker booking queue (BKG-2), reading from apps/api -
 * distinct from the existing simulated `/booking` screen. `ops` submits a
 * ready `Booking`-stage application; a different `opssup` user checks a
 * submitted `Pending checker` one. Same-actor checks are refused
 * server-side; this screen just surfaces that refusal via toast.
 */
export default function LiveBookingPage() {
  const role = useSessionRole()
  const toast = useToast()
  const [items, setItems] = React.useState<StaffApplicationListItem[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const requestIdRef = React.useRef(0)

  const applyListResult = React.useCallback(
    (requestId: number, res: Awaited<ReturnType<typeof listApplications>>) => {
      if (requestId !== requestIdRef.current) return
      if (res.ok) {
        setItems(res.data.filter((a) => a.stage === "Booking" || a.stage === "Pending checker"))
        setError(null)
      } else {
        setError(res.error)
      }
    },
    [],
  )

  React.useEffect(() => {
    const requestId = ++requestIdRef.current
    listApplications({}).then((res) => applyListResult(requestId, res))
  }, [applyListResult])

  async function load() {
    const requestId = ++requestIdRef.current
    const res = await listApplications({})
    applyListResult(requestId, res)
  }

  async function doSubmit(id: string) {
    setBusy(id)
    const res = await submitBooking(id, { idempotencyKey: `bk-${id}-${Date.now()}` })
    setBusy(null)
    if (!res.ok) {
      toast(res.error, "bad")
      return
    }
    toast("Submitted for booking")
    await load()
  }

  async function doCheck(id: string) {
    setBusy(id)
    const res = await checkBooking(id)
    setBusy(null)
    if (!res.ok) {
      toast(res.error, "bad")
      return
    }
    if (res.data.ok) toast(`Booked — loan ${res.data.loanNo}`)
    await load()
  }

  const canSubmit = role === "ops"
  const canCheck = role === "opssup"

  const columns: ListColumn<StaffApplicationListItem>[] = [
    { header: "ID", cell: (a) => <small>{a.id}</small> },
    { header: "Product", cell: (a) => a.productCode },
    { header: "Amount", cell: (a) => formatPeso(a.amount) },
    { header: "Tenor", cell: (a) => `${a.tenor} mo` },
    { header: "Stage", cell: (a) => a.stage },
    {
      header: "",
      cell: (a: StaffApplicationListItem) =>
        a.stage === "Booking" && canSubmit ? (
          <Button
            size="sm"
            disabled={busy === a.id}
            onClick={(e) => {
              e.stopPropagation()
              void doSubmit(a.id)
            }}
          >
            Submit for booking
          </Button>
        ) : a.stage === "Pending checker" && canCheck ? (
          <Button
            size="sm"
            disabled={busy === a.id}
            onClick={(e) => {
              e.stopPropagation()
              void doCheck(a.id)
            }}
          >
            Check
          </Button>
        ) : null,
    },
  ]

  return (
    <>
      <PageHeader
        eyebrow="Closing and booking"
        title="Real booking queue"
        description="Booking and Pending checker applications, read from apps/api. Submit requires the ops role; checking requires a different opssup user."
      />
      <Card>
        {error ? (
          <p role="alert">{error}</p>
        ) : items === null ? (
          <p>Loading…</p>
        ) : (
          <ListView
            label="Real booking queue"
            items={items}
            searchPlaceholder="Search application ID"
            searchText={(a) => a.id}
            columns={columns}
            rowKey={(a) => a.id}
            emptyMessage="No applications awaiting booking"
          />
        )}
      </Card>
    </>
  )
}
