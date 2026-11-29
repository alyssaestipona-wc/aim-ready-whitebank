"use client"

import { Button, Card, ListView, PageHeader, useToast, type ListColumn } from "@aim-ready/ui"
import { formatPeso } from "@aim-ready/core"
import type { BookingExceptionItem, BookingReconciliationResponse, StaffApplicationListItem } from "@aim-ready/contracts"
import * as React from "react"

import { KeyValues, Section } from "@/components/bits"
import { RuleRow } from "@/components/case/sections"
import { useSessionRole } from "@/mock"
import { checkBooking, getBookingChecklist, getBookingReconciliation, listApplications, listBookingExceptions, submitBooking } from "@/mock/actions/applications"

/**
 * Real maker-checker booking queue (BKG-1..5), reading from apps/api -
 * this is now `ops`/`opssup`'s default landing. `ops` submits a ready
 * `Booking`-stage application (gated by the real pre-booking checklist
 * below, BKG-1); a different `opssup` user checks a submitted
 * `Pending checker` one. Same-actor checks are refused server-side; this
 * screen just surfaces that refusal via toast.
 *
 * The simulated `/booking`/`/exceptions` screens are kept (not retired):
 * the still-existing simulated case-detail flow's own booking-stage action
 * links into them internally (components/case/actions-card.tsx) - they are
 * no longer anyone's default landing and are labeled as the legacy/
 * simulated walkthrough in the sidebar.
 *
 * The Exceptions and Reconciliation sections below close BKG-4's AC for
 * real.
 */
export default function LiveBookingPage() {
  const role = useSessionRole()
  const toast = useToast()
  const [items, setItems] = React.useState<StaffApplicationListItem[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const [exceptions, setExceptions] = React.useState<BookingExceptionItem[] | null>(null)
  const [reconciliation, setReconciliation] = React.useState<BookingReconciliationResponse | null>(null)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [checklist, setChecklist] = React.useState<{ label: string; pass: boolean; value: string }[] | null>(null)
  const [checklistError, setChecklistError] = React.useState<string | null>(null)
  const requestIdRef = React.useRef(0)
  const extrasRequestIdRef = React.useRef(0)
  const checklistRequestIdRef = React.useRef(0)

  const canSubmit = role === "ops"
  const canCheck = role === "opssup"
  const canSeeExtras = canSubmit || canCheck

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

  const loadExtras = React.useCallback(async () => {
    if (!canSeeExtras) return
    const requestId = ++extrasRequestIdRef.current
    const [exceptionsRes, reconciliationRes] = await Promise.all([listBookingExceptions(), getBookingReconciliation()])
    if (requestId !== extrasRequestIdRef.current) return
    setExceptions(exceptionsRes.ok ? exceptionsRes.data : [])
    setReconciliation(reconciliationRes.ok ? reconciliationRes.data : null)
  }, [canSeeExtras])

  React.useEffect(() => {
    void loadExtras()
  }, [loadExtras])

  async function load() {
    const requestId = ++requestIdRef.current
    const res = await listApplications({})
    applyListResult(requestId, res)
    await loadExtras()
  }

  async function select(a: StaffApplicationListItem) {
    if (a.stage !== "Booking" || !canSubmit) return
    setSelectedId(a.id)
    setChecklist(null)
    setChecklistError(null)
    const requestId = ++checklistRequestIdRef.current
    const res = await getBookingChecklist(a.id)
    if (requestId !== checklistRequestIdRef.current) return
    if (res.ok) {
      setChecklist(res.data.ok ? res.data.items : null)
      setChecklistError(res.data.ok ? null : res.data.error)
    } else {
      setChecklistError(res.error)
    }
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
    setSelectedId(null)
    setChecklist(null)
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

  async function doRetry(exception: BookingExceptionItem) {
    setBusy(exception.applicationId)
    const res = await submitBooking(exception.applicationId, { idempotencyKey: exception.idempotencyKey })
    setBusy(null)
    if (!res.ok) {
      toast(res.error, "bad")
      return
    }
    toast("Resubmitted for booking")
    await load()
  }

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
          (() => {
            const checklistReady = a.id === selectedId && checklist !== null
            const checklistOk = checklistReady && checklist!.every((i) => i.pass)
            const canActuallySubmit = checklistReady && checklistOk
            const title = !checklistReady
              ? "Select this row to run its pre-booking checklist first"
              : !checklistOk
                ? "Complete every checklist item first"
                : undefined
            return (
              <Button
                size="sm"
                disabled={busy === a.id || !canActuallySubmit}
                title={title}
                onClick={(e) => {
                  e.stopPropagation()
                  void doSubmit(a.id)
                }}
              >
                Submit for booking
              </Button>
            )
          })()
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

  const exceptionColumns: ListColumn<BookingExceptionItem>[] = [
    { header: "ID", cell: (e) => <small>{e.applicationId}</small> },
    { header: "Product", cell: (e) => e.productCode },
    { header: "Amount", cell: (e) => formatPeso(e.amount) },
    { header: "Error", cell: (e) => <small>{e.failureReason}</small> },
    { header: "Idempotency key", cell: (e) => <span className="mono">{e.idempotencyKey}</span> },
    { header: "Attempts", cell: (e) => e.attempts },
    {
      header: "",
      cell: (e: BookingExceptionItem) =>
        canSubmit ? (
          <Button
            size="sm"
            variant="primary"
            disabled={busy === e.applicationId}
            onClick={(ev) => {
              ev.stopPropagation()
              void doRetry(e)
            }}
          >
            Retry booking
          </Button>
        ) : null,
    },
  ]

  return (
    <>
      <PageHeader
        eyebrow="Closing and booking"
        title="Booking"
        description="Booking and Pending checker applications, read from apps/api. Submit requires the ops role; checking requires a different opssup user."
      />
      <Card>
        {error ? (
          <p role="alert">{error}</p>
        ) : items === null ? (
          <p>Loading…</p>
        ) : (
          <ListView
            label="Booking queue"
            items={items}
            searchPlaceholder="Search application ID"
            searchText={(a) => a.id}
            columns={columns}
            rowKey={(a) => a.id}
            onRowActivate={(a) => void select(a)}
            emptyMessage="No applications awaiting booking"
          />
        )}
      </Card>
      {canSubmit && selectedId && (
        <Section title={`Pre-booking checklist · ${selectedId}`} className="mt-3.5">
          {checklistError ? (
            <p role="alert">{checklistError}</p>
          ) : checklist === null ? (
            <p>Loading…</p>
          ) : (
            checklist.map((i) => <RuleRow key={i.label} res={i.pass ? "p" : "f"} label={i.label} value={i.value} />)
          )}
        </Section>
      )}
      {canSeeExtras && (
        <>
          <Card className="mt-3.5">
            {exceptions === null ? (
              <p>Loading…</p>
            ) : (
              <ListView
                label="Booking exceptions"
                items={exceptions}
                searchPlaceholder="Search application ID"
                searchText={(e) => `${e.applicationId} ${e.idempotencyKey}`}
                columns={exceptionColumns}
                rowKey={(e) => e.applicationId}
                emptyMessage="No exceptions. Every booking reconciled with core."
              />
            )}
          </Card>
          <Section title="Reconciliation · live" className="mt-3.5">
            {reconciliation ? (
              <KeyValues
                items={[
                  ["Bookings sent to core", String(reconciliation.bookingsSent)],
                  ["Accounts confirmed by core", String(reconciliation.accountsConfirmed)],
                  ["Open exceptions", String(reconciliation.openExceptions)],
                  ["Duplicates detected", String(reconciliation.duplicatesDetected)],
                ]}
              />
            ) : (
              <p>Loading…</p>
            )}
          </Section>
        </>
      )}
    </>
  )
}
