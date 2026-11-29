"use client"

import * as React from "react"
import { formatPeso } from "@aim-ready/core"
import { Button, Checkbox, EmptyState, Input, Label, useToast } from "@aim-ready/ui"
import type { BorrowerApplicationListItem, BorrowerDisclosureResponse } from "@aim-ready/contracts"

import { BwCard, CheckRow, ErrorNote, PageSkeleton, PageTitle } from "@/components/portal"
import { StatusPillFor } from "@/components/status-view"
import { decodeSessionToken } from "@/lib/decode-session-token"
import { acceptOffer, getDisclosure, getSessionToken, listMyApplications, signDocuments } from "@/lib/applications"
import { plainStatusForStage } from "@/lib/plain-status"

const REFETCH_MS = 30_000

type DisclosureState = { loading: true } | { loading: false; data: BorrowerDisclosureResponse } | { loading: false; error: string }

/**
 * Real Truth-in-Lending disclosure for an `Offer`-stage application, fetched
 * on demand when opened. No stale-response guard is needed here (unlike the
 * page-level list fetch): each toggle only ever has one fetch in flight at a
 * time (the button is a single open/close action, not a value that can
 * change mid-fetch), and `setState` always applies the latest (and only)
 * response for this application's own, never-reused component instance.
 */
function LoanTerms({ applicationId }: { applicationId: string }) {
  const [open, setOpen] = React.useState(false)
  const [state, setState] = React.useState<DisclosureState | null>(null)

  async function toggle() {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    setState({ loading: true })
    const res = await getDisclosure(applicationId)
    setState(res.ok ? { loading: false, data: res.data } : { loading: false, error: res.error })
  }

  return (
    <div className="mt-2.5">
      <Button variant="ghost" size="sm" onClick={() => void toggle()}>
        {open ? "Hide loan terms" : "View loan terms"}
      </Button>
      {open && state && (
        <div className="mt-2 rounded-xl border border-border bg-paper p-3 text-sm">
          {state.loading ? (
            <p className="m-0 text-muted-foreground">Loading…</p>
          ) : "error" in state ? (
            <p role="alert" className="m-0 text-danger">
              {state.error}
            </p>
          ) : (
            <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-1.5">
              <dt className="text-muted-foreground">Amount financed</dt>
              <dd className="m-0 text-right">{formatPeso(state.data.principal)}</dd>
              <dt className="text-muted-foreground">Fee</dt>
              <dd className="m-0 text-right">{formatPeso(state.data.fee)}</dd>
              <dt className="text-muted-foreground">Net proceeds</dt>
              <dd className="m-0 text-right">{formatPeso(state.data.netProceeds)}</dd>
              <dt className="text-muted-foreground">Monthly payment</dt>
              <dd className="m-0 text-right">{formatPeso(state.data.monthlyPayment)}</dd>
              <dt className="text-muted-foreground">Total of payments</dt>
              <dd className="m-0 text-right">{formatPeso(state.data.totalOfPayments)}</dd>
              <dt className="text-muted-foreground">Finance charge</dt>
              <dd className="m-0 text-right">{formatPeso(state.data.financeCharge)}</dd>
              <dt className="text-muted-foreground">Effective rate</dt>
              <dd className="m-0 text-right">{state.data.effectiveRatePct.toFixed(2)}%</dd>
            </dl>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Accept-offer action for an `Offer`-stage application - ported from the
 * simulated console's own `/offer` page (`actions.acceptOffer(ack)`), same
 * refusal message, adapted to the real list card's smaller footprint (no
 * separate route; the disclosure itself is already shown via `LoanTerms`
 * above this action).
 */
function AcceptOfferAction({ applicationId, onDone }: { applicationId: string; onDone: () => void }) {
  const toast = useToast()
  const [ack, setAck] = React.useState(false)
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  async function submit() {
    setBusy(true)
    const res = await acceptOffer(applicationId, ack)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    if (!res.data.ok) return setError(res.data.error)
    setError("")
    toast("Offer accepted. We'll send your documents to sign.")
    onDone()
  }

  return (
    <div className="mt-2.5">
      <CheckRow id={`bw-ack-${applicationId}`} control={<Checkbox id={`bw-ack-${applicationId}`} checked={ack} onCheckedChange={(c) => setAck(c === true)} />}>
        I’ve read and understood the disclosure statement.
      </CheckRow>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button variant="primary" wide className="mt-2" disabled={!ack || busy} onClick={() => void submit()}>
        Accept offer
      </Button>
    </div>
  )
}

/**
 * Document-signing action for a `Documentation`-stage application - ported
 * from the simulated console's own `/sign` page (`actions.signDocuments`),
 * same validation messages. SIMULATED e-signature: typed name plus an
 * agreement checkbox, no real signature image or crypto (see design.md's
 * non-goals). Signs every currently pending closing document at once.
 */
function SignDocumentsAction({ applicationId, onDone }: { applicationId: string; onDone: () => void }) {
  const toast = useToast()
  const [name, setName] = React.useState("")
  const [agree, setAgree] = React.useState(false)
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  async function submit() {
    setBusy(true)
    const res = await signDocuments(applicationId, name, agree)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    if (!res.data.ok) return setError(res.data.error)
    setError("")
    toast("Signed. We're setting up your loan.")
    onDone()
  }

  return (
    <div className="mt-2.5">
      <Label htmlFor={`sg-name-${applicationId}`}>Type your full name to sign</Label>
      <Input
        id={`sg-name-${applicationId}`}
        autoComplete="name"
        className="mt-1"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          if (error) setError("")
        }}
      />
      <div className="mt-2">
        <CheckRow
          id={`sg-agree-${applicationId}`}
          control={<Checkbox id={`sg-agree-${applicationId}`} checked={agree} onCheckedChange={(c) => setAgree(c === true)} />}
        >
          I agree to sign these documents electronically.
        </CheckRow>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button variant="primary" wide className="mt-2" disabled={busy} onClick={() => void submit()}>
        Sign documents
      </Button>
    </div>
  )
}

/**
 * Real, non-simulated screen: the borrower's own applications from
 * apps/api (borrower-real-application-status) - distinct from the
 * simulated `/` home page, which still drives the fully-simulated
 * post-apply flow. Refetches on a fixed interval and on tab focus so
 * updates show up without a manual refresh.
 */
export default function MyApplicationsPage() {
  const [items, setItems] = React.useState<BorrowerApplicationListItem[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  // Bumped on every fetch kicked off, so a response that resolves after a
  // newer request has started is dropped instead of clobbering fresher
  // state (interval tick racing a focus-triggered refetch).
  const requestIdRef = React.useRef(0)

  const applyResult = React.useCallback((requestId: number, res: Awaited<ReturnType<typeof listMyApplications>>) => {
    if (requestId !== requestIdRef.current) return
    if (res.ok) {
      setItems(res.data)
      setError(null)
    } else {
      setError(res.error)
    }
  }, [])

  const load = React.useCallback(() => {
    const requestId = ++requestIdRef.current
    listMyApplications().then((res) => applyResult(requestId, res))
  }, [applyResult])

  React.useEffect(() => {
    const requestId = ++requestIdRef.current
    listMyApplications().then((res) => applyResult(requestId, res))
    const timer = setInterval(load, REFETCH_MS)
    const onVisible = () => {
      if (document.visibilityState === "visible") load()
    }
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("focus", load)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("focus", load)
    }
  }, [load, applyResult])

  const token = getSessionToken()
  const identity = token ? decodeSessionToken(token) : null

  if (error) {
    return (
      <div>
        <PageTitle title="My applications" />
        <div role="alert" className="text-sm text-danger">
          {error}
        </div>
      </div>
    )
  }

  if (!items) return <PageSkeleton />

  return (
    <div>
      <PageTitle title="My applications" />
      {identity && <p className="m-0 mb-3.5 text-sm text-muted-foreground">Signed in as {identity.email}</p>}
      {items.length ? (
        items.map((a) => {
          const st = plainStatusForStage(a.stage, a.declineReasonCode)
          return (
            <BwCard key={a.id}>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  {a.productCode} · {formatPeso(a.amount)} · {a.tenor} mo
                </span>
                <StatusPillFor status={st} />
              </div>
              <h3 className="text-base tracking-[-0.02em]">{st.h}</h3>
              <p className="mt-1.5 mb-0 text-sm text-muted-foreground">{st.p}</p>
              {a.stage === "Offer" && (
                <>
                  <LoanTerms applicationId={a.id} />
                  <AcceptOfferAction applicationId={a.id} onDone={load} />
                </>
              )}
              {a.stage === "Documentation" && <SignDocumentsAction applicationId={a.id} onDone={load} />}
            </BwCard>
          )
        })
      ) : (
        <EmptyState className="pt-[60px]" title="No applications yet" hint="Apply for a loan to see its status here." />
      )}
    </div>
  )
}
