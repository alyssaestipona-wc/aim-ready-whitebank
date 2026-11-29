"use client"

import * as React from "react"
import { formatPeso } from "@aim-ready/core"
import { Button, Checkbox, CoreLabel, EmptyState, Input, Label, Pager, paginate, useToast } from "@aim-ready/ui"
import type { BorrowerApplicationListItem, BorrowerDisclosureResponse, LoanViewResponse } from "@aim-ready/contracts"

import { Amount, BwCard, BwList, CheckRow, ErrorNote, PageSkeleton, PageTitle, SectionLabel } from "@/components/portal"
import { StatusPillFor } from "@/components/status-view"
import { acceptOffer, getDisclosure, getLoan, listMyApplications, signDocuments } from "@/lib/applications"
import { plainStatusForStage } from "@/lib/plain-status"
import { getSignedInEmail } from "@/lib/session-cookie"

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

const LOAN_SCHEDULE_PAGE_SIZE = 12

type LoanState = { loading: true } | { loading: false; data: LoanViewResponse } | { loading: false; error: string }

/**
 * SS-3's real loan view: the account/schedule/transactions (genuinely
 * core-banking data, labeled with `CoreLabel`) and release details/effective
 * rate (disclosure math, NOT core-banking data - per
 * `real-loan-view`'s spec, these must NOT carry the core-banking label).
 * Fetched once on mount, not gated behind a toggle like `LoanTerms` -
 * `Disbursed` is the application's terminal, current state, so the loan is
 * shown directly rather than behind an extra click. Ported from the
 * simulated console's own `/loan` page's UX shape.
 */
function LoanView({ applicationId }: { applicationId: string }) {
  const [state, setState] = React.useState<LoanState>({ loading: true })
  const [page, setPage] = React.useState(1)

  React.useEffect(() => {
    let cancelled = false
    getLoan(applicationId).then((res) => {
      if (cancelled) return
      setState(res.ok ? { loading: false, data: res.data } : { loading: false, error: res.error })
    })
    return () => {
      cancelled = true
    }
  }, [applicationId])

  if (state.loading) {
    return (
      <div className="mt-2.5">
        <p className="m-0 text-sm text-muted-foreground">Loading your loan…</p>
      </div>
    )
  }
  if ("error" in state) {
    return (
      <div className="mt-2.5">
        <p role="alert" className="m-0 text-sm text-danger">
          {state.error}
        </p>
      </div>
    )
  }

  const { account, schedule, netProceeds, effectiveRatePct } = state.data
  const pg = paginate(schedule, page, LOAN_SCHEDULE_PAGE_SIZE)
  // One destination (the common case) keeps the single, net-of-fee
  // "Released" line as before; a product configured to split disbursement
  // across destinations shows each one's own raw amount instead, since net
  // proceeds is a single aggregate figure, not attributed per destination.
  const releasedRows: [string, string][] =
    account.disbursements.length > 1
      ? account.disbursements.map((d, i) => [`Released (${i + 1} of ${account.disbursements.length})`, `${formatPeso(d.amount)} to ${d.label}`])
      : [["Released", `${formatPeso(netProceeds)} to ${account.disbursements[0]!.label}`]]

  return (
    <div className="mt-2.5">
      <p className="m-0 mb-2.5">
        <CoreLabel />
      </p>
      <BwCard dark>
        <div className="text-xs text-white/60">Outstanding balance · {account.loanNo}</div>
        <Amount className="text-white">{formatPeso(account.principal, { decimals: 2 })}</Amount>
      </BwCard>
      <BwList
        rows={[
          ["Loan", account.loanNo],
          ...releasedRows,
          ["Term", `${account.tenor} months`],
          ["Effective rate", `${effectiveRatePct.toFixed(2)}% a year`],
        ]}
      />
      <p className="m-0 mt-1.5 text-2xs text-muted-foreground">Release details and effective rate are calculated figures, not read from core banking.</p>
      <SectionLabel>Repayment schedule · {account.tenor} payments</SectionLabel>
      <div className="overflow-hidden rounded-2xl border border-border bg-paper">
        <ul aria-label="Repayment schedule" className="m-0 list-none p-0">
          {pg.rows.map((r) => (
            <li key={r.period} className="flex justify-between gap-2.5 border-t border-border-soft px-3.5 py-[11px] text-sm first:border-t-0">
              <span className="text-muted-foreground">Payment {r.period}</span>
              <b className="text-right font-semibold text-strong tabular-nums">
                {formatPeso(r.payment, { decimals: 2 })}
                <br />
                <small className="font-normal text-muted-foreground">balance {formatPeso(r.balance, { decimals: 2 })}</small>
              </b>
            </li>
          ))}
        </ul>
      </div>
      <Pager page={pg} onPage={setPage} className="mt-2.5" />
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

const CLOSING_DOCUMENT_ITEMS = [
  { itemId: "disclosure-statement", label: "Disclosure statement" },
  { itemId: "loan-agreement", label: "Loan agreement" },
  { itemId: "promissory-note", label: "Promissory note" },
] as const

/**
 * Download links for the real, generated-and-signed closing documents
 * (DOC-4) once they exist (`Booking` stage onward) - fixes the whole-app
 * bug scan's "no real document generation anywhere" finding. The three
 * item ids are fixed (`requiredClosingDocumentItems()` in apps/api), not
 * fetched per-application, since this screen doesn't otherwise read the
 * per-item checklist - a missing/undownloadable item 404s from the proxy
 * same as any other not-found document, not a broken link silently.
 */
function ClosingDocumentLinks({ applicationId }: { applicationId: string }) {
  return (
    <div className="mt-2.5 flex flex-col gap-1 text-sm">
      {CLOSING_DOCUMENT_ITEMS.map((item) => (
        <a key={item.itemId} href={`/api/proxy/applications/${applicationId}/documents/${item.itemId}/file`}>
          Download {item.label}
        </a>
      ))}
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

  const signedInEmail = getSignedInEmail()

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
      {signedInEmail && <p className="m-0 mb-3.5 text-sm text-muted-foreground">Signed in as {signedInEmail}</p>}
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
              {(a.stage === "Booking" || a.stage === "Disbursed") && <ClosingDocumentLinks applicationId={a.id} />}
              {a.stage === "Disbursed" && <LoanView applicationId={a.id} />}
            </BwCard>
          )
        })
      ) : (
        <EmptyState className="pt-[60px]" title="No applications yet" hint="Apply for a loan to see its status here." />
      )}
    </div>
  )
}
