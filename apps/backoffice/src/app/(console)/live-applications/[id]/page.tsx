"use client"

import { Badge, Button, Card, Checkbox, ConfirmDialog, Input, NativeSelect, NativeSelectOption, Textarea, useToast, PageHeader } from "@aim-ready/ui"
import { formatPeso, fromCentavos, toCentavos } from "@aim-ready/core"
import { BANK_STATEMENT_ITEM_ID, INFO_REQUEST_ITEMS, OVERRIDE_REASON_CODES, type StaffApplicationDetail } from "@aim-ready/contracts"
import { useParams } from "next/navigation"
import * as React from "react"

import { useSessionRole } from "@/mock"
import { DECLINE_CODES } from "@/mock/constants"
import { getIdentity } from "@/mock/session"
import {
  analyzeBankStatement,
  decideApplication,
  getApplication,
  previewApproval,
  recommendApplication,
  requestInfo,
  resolveInfo,
  returnToOfficer,
  revealGovernmentId,
  uploadDocument,
  verifyDocument,
} from "@/mock/actions/applications"

const INFO_REQUEST_ITEM_LABELS = new Map<string, string>(INFO_REQUEST_ITEMS)

function SlaLine({ hours }: { hours: number | null }) {
  if (hours === null) return null
  if (hours < 0) return <p>SLA: <Badge variant="bad">{hours}h (breached)</Badge></p>
  if (hours <= 2) return <p>SLA: <Badge variant="warn">{hours}h left</Badge></p>
  return <p>SLA: {hours}h left</p>
}

function currentSub(): string | null {
  return getIdentity()?.sub ?? null
}

type Decision = {
  score: number | null
  grade: string | null
  pd: number | null
  outcome: string
  trigger: string
  ruleSetVersion: string
  modelVersion: string
  reasons: { t: string; pos: boolean }[]
  rules: { id: string; name: string; res: "p" | "w" | "f"; val: string }[]
  /** Present on every real `DecisionRecord` (packages/core) - omitted above until now, not actually missing from the API response. */
  bands: { approve: number; decline: number }
  inputs: {
    product: string
    amount: number
    age: number
    sanctions: boolean
    defaulted: boolean
    bureau: string
    years: number
    dti: number
    mismatch: number
    stable: boolean
  }
}

/** WF-4's stage tracker, adapted to the real stage set - no real `'Submitted'`/`'Checks'` stage exists (the decision pipeline runs synchronously at creation, so an application is already past both the moment it's queryable), and `'Info requested'`/`'Pending checker'` are real sub-states of `'Review'`/`'Booking'` for tracker purposes, same collapse the simulated screen's own tracker used. */
const REAL_STAGES = ["Review", "Approval", "Offer", "Documentation", "Booking", "Disbursed"] as const
const REAL_TRACK_MAP: Record<string, (typeof REAL_STAGES)[number]> = { "Info requested": "Review", "Pending checker": "Booking" }

function StageTracker({ stage }: { stage: string }) {
  const stopped = stage === "Declined" || stage === "Withdrawn"
  const steps = stopped ? (["Review", "Approval", stage] as const) : REAL_STAGES
  const current = REAL_TRACK_MAP[stage] ?? stage
  const ci = REAL_STAGES.indexOf(current as (typeof REAL_STAGES)[number])
  return (
    <ol aria-label="Stage tracker" style={{ display: "flex", listStyle: "none", padding: 0, gap: 8, overflowX: "auto" }}>
      {steps.map((st, i) => {
        const state = stopped ? (i < 2 ? "done" : "stop") : i < ci ? "done" : i === ci ? "cur" : "todo"
        return (
          <li key={st} aria-current={state === "cur" ? "step" : undefined}>
            <Badge variant={state === "stop" ? "bad" : state === "cur" ? "warn" : state === "done" ? "ok" : "neutral"}>{st}</Badge>
          </li>
        )
      })}
    </ol>
  )
}

/**
 * Real application detail from apps/api - decision summary, consents, the
 * officer's recommend action, the approver's approve/decline/return
 * actions, and the AI-recommendation/final-decision distinction
 * (decisioning-recommendation-and-overrides' own addition, replacing
 * staff-decisioning-actions' temporary "approver decides Review directly"
 * simplification).
 */
export default function LiveApplicationDetailPage() {
  const params = useParams<{ id: string }>()
  const role = useSessionRole()
  const toast = useToast()
  const [data, setData] = React.useState<StaffApplicationDetail | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [reasonCode, setReasonCode] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const [requestItems, setRequestItems] = React.useState<string[]>([])
  const [requestMessage, setRequestMessage] = React.useState("")
  const [recDecision, setRecDecision] = React.useState<"approve" | "counter" | "decline">("approve")
  const [recAmount, setRecAmount] = React.useState("")
  const [recTenor, setRecTenor] = React.useState("")
  const [recReasonCode, setRecReasonCode] = React.useState("")
  const [recNote, setRecNote] = React.useState("")
  const [approveOpen, setApproveOpen] = React.useState(false)
  const [approvePreview, setApprovePreview] = React.useState<{ monthlyPayment: number } | { error: string } | null>(null)
  const [uploadItemId, setUploadItemId] = React.useState("")
  const [uploadChoice, setUploadChoice] = React.useState<"" | "ok" | "type" | "size">("")
  const [uploadError, setUploadError] = React.useState("")
  const [documentBusy, setDocumentBusy] = React.useState<string | null>(null)
  const [bankStatementChoice, setBankStatementChoice] = React.useState("")
  const [bankStatementError, setBankStatementError] = React.useState("")
  const [bankStatementBusy, setBankStatementBusy] = React.useState(false)
  const [governmentId, setGovernmentId] = React.useState<string | null>(null)
  const [governmentIdError, setGovernmentIdError] = React.useState("")
  const [governmentIdBusy, setGovernmentIdBusy] = React.useState(false)
  const [recordOpen, setRecordOpen] = React.useState(false)

  const load = React.useCallback(async () => {
    const res = await getApplication(params.id)
    if (res.ok) {
      setData(res.data)
      setError(null)
    } else {
      setError(res.error)
    }
  }, [params.id])

  React.useEffect(() => {
    let cancelled = false
    getApplication(params.id).then((res) => {
      if (cancelled) return
      if (res.ok) {
        setData(res.data)
        setRecAmount(String(fromCentavos(res.data.aiRecommendation?.amount ?? res.data.amount)))
        setRecTenor(String(res.data.tenor))
      } else {
        setError(res.error)
      }
    })
    return () => {
      cancelled = true
    }
  }, [params.id])

  async function decide(decision: "decline") {
    if (!reasonCode) {
      toast("Choose a reason before declining.", "bad")
      return
    }
    if (data?.recommendation?.by === currentSub()) {
      toast("You recommended this case. A different approver must decide it.", "bad")
      return
    }
    setSubmitting(true)
    try {
      const res = await decideApplication(params.id, { decision, reasonCode })
      if (!res.ok) {
        toast(res.error, "bad")
        return
      }
      setReasonCode("")
      toast("Application declined.")
      // Keep the actions disabled (`submitting`) until this reload lands,
      // so the stage-gated Approve/Decline controls can't be clicked again
      // on stale data before they know the application was already decided.
      await load()
    } finally {
      setSubmitting(false)
    }
  }

  /**
   * Opens the confirm-before-send dialog and fetches the real repayment
   * preview (WF-9: "shows the monthly repayment and requires confirmation
   * before the offer is sent"). The segregation-of-duties check runs here,
   * before the dialog opens, so an approver blocked from approving their
   * own recommendation sees the same immediate inline error as before,
   * without a network call or a dialog that would only refuse on confirm.
   */
  async function openApproveConfirm() {
    if (data?.recommendation?.by === currentSub()) {
      toast("You recommended this case. A different approver must decide it.", "bad")
      return
    }
    setApproveOpen(true)
    setApprovePreview(null)
    const res = await previewApproval(params.id)
    if (!res.ok) {
      setApprovePreview({ error: res.error })
    } else if (!res.data.ok) {
      setApprovePreview({ error: res.data.error })
    } else {
      setApprovePreview({ monthlyPayment: res.data.monthlyPayment })
    }
  }

  /** `ConfirmDialog`'s own contract: return an error string to keep it open, nothing to close it. */
  async function confirmApprove(): Promise<string | undefined> {
    const res = await decideApplication(params.id, { decision: "approve" })
    if (!res.ok) return res.error
    if (res.data.ok && res.data.stage === "Offer") {
      toast(`Approved — monthly repayment ${formatPeso(res.data.monthlyPayment)}.`)
    }
    await load()
    return undefined
  }

  async function returnCase() {
    setSubmitting(true)
    try {
      const res = await returnToOfficer(params.id)
      if (!res.ok) {
        toast(res.error, "bad")
        return
      }
      toast("Returned to the officer for more analysis.")
      await load()
    } finally {
      setSubmitting(false)
    }
  }

  async function sendRecommendation() {
    const amountPesos = Number(recAmount)
    if (recDecision !== "decline" && !(amountPesos > 0)) {
      toast("Enter an amount.", "bad")
      return
    }
    const tenorMonths = Number(recTenor)
    if (recDecision !== "decline" && !(tenorMonths > 0)) {
      toast("Enter a tenor.", "bad")
      return
    }
    const ai = data?.aiRecommendation
    const flip = recDecision === "decline"
    const differs = ai != null && (flip || toCentavos(amountPesos) !== ai.amount || tenorMonths !== ai.tenor)
    if (differs && !recReasonCode) {
      toast("This differs from the AI recommendation. Choose a reason code.", "bad")
      return
    }
    setSubmitting(true)
    try {
      const res = await recommendApplication(params.id, {
        decision: recDecision,
        amount: recDecision === "decline" ? null : toCentavos(amountPesos),
        tenor: tenorMonths || 0,
        reasonCode: recReasonCode || undefined,
        note: recNote || undefined,
      })
      if (!res.ok) {
        toast(res.error, "bad")
        return
      }
      toast("Recommendation sent to the approver.")
      setRecReasonCode("")
      setRecNote("")
      await load()
    } finally {
      setSubmitting(false)
    }
  }

  async function sendRequestInfo() {
    if (requestItems.length === 0) {
      toast("Choose at least one item to request.", "bad")
      return
    }
    if (!requestMessage.trim()) {
      toast("Write a message to the borrower.", "bad")
      return
    }
    setSubmitting(true)
    try {
      const res = await requestInfo(params.id, { items: requestItems, message: requestMessage })
      if (!res.ok) {
        toast(res.error, "bad")
        return
      }
      setRequestItems([])
      setRequestMessage("")
      toast("Information requested from the borrower.")
      await load()
    } finally {
      setSubmitting(false)
    }
  }

  async function markResolved() {
    setSubmitting(true)
    try {
      const res = await resolveInfo(params.id)
      if (!res.ok) {
        toast(res.error, "bad")
        return
      }
      toast("Marked resolved — back in Review.")
      await load()
    } finally {
      setSubmitting(false)
    }
  }

  const UPLOAD_CHOICES: Record<"ok" | "type" | "size", { fileName: string; sizeBytes: number; mimeType: string }> = {
    ok: { fileName: "id_front.pdf", sizeBytes: 2_400_000, mimeType: "application/pdf" },
    type: { fileName: "id_photo.heic", sizeBytes: 3_100_000, mimeType: "image/heic" },
    size: { fileName: "id_scan.pdf", sizeBytes: 41 * 1024 * 1024, mimeType: "application/pdf" },
  }

  async function uploadSelected() {
    if (!uploadItemId || !uploadChoice) {
      setUploadError("Choose an item and a file.")
      return
    }
    setUploadError("")
    setDocumentBusy(uploadItemId)
    try {
      const res = await uploadDocument(params.id, { itemId: uploadItemId, ...UPLOAD_CHOICES[uploadChoice] })
      if (!res.ok) {
        setUploadError(res.error)
        return
      }
      setUploadItemId("")
      setUploadChoice("")
      toast("Document received.")
      await load()
    } finally {
      setDocumentBusy(null)
    }
  }

  async function verifySelected(itemId: string) {
    setDocumentBusy(itemId)
    try {
      const res = await verifyDocument(params.id, itemId)
      if (!res.ok) {
        toast(res.error, "bad")
        return
      }
      toast("Document verified.")
      await load()
    } finally {
      setDocumentBusy(null)
    }
  }

  const BANK_STATEMENT_CHOICES: Record<"ok" | "type" | "size", { fileName: string; sizeBytes: number; mimeType: string }> = {
    ok: { fileName: "statement_3mo.pdf", sizeBytes: 3_800_000, mimeType: "application/pdf" },
    type: { fileName: "statement.heic", sizeBytes: 2_900_000, mimeType: "image/heic" },
    size: { fileName: "statement_scan.pdf", sizeBytes: 41 * 1024 * 1024, mimeType: "application/pdf" },
  }

  async function analyzeBankStatementSelected() {
    if (!bankStatementChoice) {
      setBankStatementError("Choose a file.")
      return
    }
    setBankStatementError("")
    setBankStatementBusy(true)
    try {
      const res = await analyzeBankStatement(
        params.id,
        BANK_STATEMENT_CHOICES[bankStatementChoice as "ok" | "type" | "size"],
      )
      if (!res.ok) {
        setBankStatementError(res.error)
        return
      }
      setBankStatementChoice("")
      toast("Bank statement analyzed.")
      await load()
    } finally {
      setBankStatementBusy(false)
    }
  }

  async function revealGovernmentIdSelected() {
    setGovernmentIdError("")
    setGovernmentIdBusy(true)
    try {
      const res = await revealGovernmentId(params.id)
      if (!res.ok) {
        setGovernmentIdError(res.error)
        return
      }
      setGovernmentId(res.data.governmentId)
    } finally {
      setGovernmentIdBusy(false)
    }
  }

  if (error) return <p role="alert">{error}</p>
  if (!data) return <p>Loading…</p>

  const decision = data.decision as Decision
  const sub = currentSub()
  const canRecommend = role === "officer" && data.stage === "Review" && data.assigneeId === sub
  const canDecide = role === "approver" && data.stage === "Approval" && data.recommendation !== null
  const canRequestInfo = role === "officer" && data.stage === "Review"
  const canResolveInfo = role === "officer" && data.stage === "Info requested"
  const canManageDocuments = role === "officer"
  const bankStatementPending = data.stage === "Info requested" && (data.infoRequestItems ?? []).includes(BANK_STATEMENT_ITEM_ID)
  const canAnalyzeBankStatement = role === "officer" && bankStatementPending

  return (
    <>
      <PageHeader
        eyebrow={data.productCode}
        title={`Application ${data.id}`}
        description={`${formatPeso(data.amount)} over ${data.tenor} months — ${data.purpose}`}
        actions={
          canDecide ? (
            <>
              <NativeSelect aria-label="Decline reason" value={reasonCode} onChange={(e) => setReasonCode(e.target.value)}>
                <NativeSelectOption value="">Decline reason…</NativeSelectOption>
                {DECLINE_CODES.map((c) => (
                  <NativeSelectOption key={c} value={c}>
                    {c}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <Button variant="ghost" disabled={submitting} onClick={() => returnCase()}>
                Return to officer
              </Button>
              <Button variant="ghost" disabled={submitting} onClick={() => decide("decline")}>
                Decline
              </Button>
              <Button disabled={submitting} onClick={() => openApproveConfirm()}>
                Approve
              </Button>
            </>
          ) : canResolveInfo ? (
            <Button disabled={submitting} onClick={() => markResolved()}>
              Mark resolved
            </Button>
          ) : undefined
        }
      />
      <StageTracker stage={data.stage} />
      <SlaLine hours={data.slaHoursLeft} />
      {canRecommend && (
        <Card>
          <h2>Recommend a decision</h2>
          {data.aiRecommendation && (
            <p>
              AI recommendation: approve {formatPeso(data.aiRecommendation.amount)} / {data.aiRecommendation.tenor} months
            </p>
          )}
          <NativeSelect aria-label="Recommendation" value={recDecision} onChange={(e) => setRecDecision(e.target.value as typeof recDecision)}>
            <NativeSelectOption value="approve">Approve</NativeSelectOption>
            <NativeSelectOption value="counter">Counter-offer</NativeSelectOption>
            <NativeSelectOption value="decline">Decline</NativeSelectOption>
          </NativeSelect>
          {recDecision !== "decline" && (
            <>
              <Input
                aria-label="Recommended amount"
                type="number"
                value={recAmount}
                onChange={(e) => setRecAmount(e.target.value)}
              />
              <Input
                aria-label="Recommended tenor"
                type="number"
                value={recTenor}
                onChange={(e) => setRecTenor(e.target.value)}
              />
            </>
          )}
          <NativeSelect aria-label="Reason code" value={recReasonCode} onChange={(e) => setRecReasonCode(e.target.value)}>
            <NativeSelectOption value="">Reason (if it differs from the AI)…</NativeSelectOption>
            {OVERRIDE_REASON_CODES.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {c}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Textarea
            aria-label="Note"
            placeholder="Note for the approver (optional)…"
            value={recNote}
            onChange={(e) => setRecNote(e.target.value)}
          />
          <Button disabled={submitting} onClick={() => sendRecommendation()}>
            Send recommendation
          </Button>
        </Card>
      )}
      {data.recommendation && (
        <Card>
          <h2>Officer recommendation</h2>
          <p>
            {data.recommendation.decision === "decline"
              ? "Decline"
              : `${data.recommendation.decision === "counter" ? "Counter-offer" : "Approve"} ${formatPeso(data.recommendation.amount)} / ${data.recommendation.tenor} months`}
            {data.recommendation.overrideLevel && (
              <> · <Badge variant={data.recommendation.overrideLevel === "above" ? "warn" : undefined}>override ({data.recommendation.overrideLevel} threshold)</Badge></>
            )}
          </p>
          {data.recommendation.reasonCode && <p>Reason: {data.recommendation.reasonCode}</p>}
          {data.recommendation.note && <p>Note: {data.recommendation.note}</p>}
        </Card>
      )}
      {canRequestInfo && (
        <Card>
          <h2>Request information</h2>
          <ul style={{ listStyle: "none", padding: 0 }}>
            {INFO_REQUEST_ITEMS.map(([id, label]) => (
              <li key={id}>
                <label>
                  <Checkbox
                    checked={requestItems.includes(id)}
                    onCheckedChange={(checked) =>
                      setRequestItems((prev) =>
                        checked ? [...prev, id] : prev.filter((x) => x !== id),
                      )
                    }
                  />{" "}
                  {label}
                </label>
              </li>
            ))}
          </ul>
          <Textarea
            aria-label="Message to borrower"
            placeholder="Message to the borrower…"
            value={requestMessage}
            onChange={(e) => setRequestMessage(e.target.value)}
          />
          <Button disabled={submitting} onClick={() => sendRequestInfo()}>
            Send request
          </Button>
        </Card>
      )}
      {data.stage === "Info requested" && (
        <Card>
          <h2>Information requested</h2>
          {data.infoRequestMessage && <p>{data.infoRequestMessage}</p>}
          {data.infoRequestItems && (
            <ul>
              {data.infoRequestItems.map((id) => (
                <li key={id}>{INFO_REQUEST_ITEM_LABELS.get(id) ?? id}</li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {data.aiRecommendation && !data.decidedAt && (
        <Card>
          <h2>AI recommendation</h2>
          <p>
            Approve {formatPeso(data.aiRecommendation.amount)} / {data.aiRecommendation.tenor} months
          </p>
        </Card>
      )}
      {data.decidedAt && (
        <Card>
          <h2>Final decision</h2>
          <p>
            {data.stage === "Offer" ? "Approved" : "Declined"} by {data.reviewerId} on {data.decidedAt}
            {data.declineReasonCode && <> · {data.declineReasonCode}</>}
          </p>
        </Card>
      )}
      <Card>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h2>Decision summary</h2>
          <Button size="sm" onClick={() => setRecordOpen(true)}>
            Decision record
          </Button>
        </div>
        <p>
          Outcome: <Badge>{decision.outcome}</Badge>
          {decision.grade && <> · Grade {decision.grade}</>}
          {decision.score !== null && <> · Score {decision.score}</>}
        </p>
        {decision.trigger && <p>Trigger: {decision.trigger}</p>}
        <p>
          Rule-set {decision.ruleSetVersion} · Model {decision.modelVersion}
        </p>
        {decision.reasons.length > 0 && (
          <ul>
            {decision.reasons.map((r, i) => (
              <li key={i}>
                {r.pos ? "+" : "−"} {r.t}
              </li>
            ))}
          </ul>
        )}
        {decision.rules.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Rule</th>
                <th>Result</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              {decision.rules.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td>
                  <td>{r.res === "p" ? "Pass" : r.res === "f" ? "Fail" : "Warn"}</td>
                  <td>{r.val}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card>
        <h2>Documents</h2>
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Status</th>
              <th>File</th>
              {canManageDocuments && <th />}
            </tr>
          </thead>
          <tbody>
            {data.documents.map((d) => (
              <tr key={d.itemId}>
                <td>{d.label}</td>
                <td>
                  <Badge
                    variant={
                      d.status === "Verified" || d.status === "Signed" || d.status === "Acknowledged"
                        ? "ok"
                        : d.status === "Received" || d.status === "Sent for signature"
                          ? "warn"
                          : "neutral"
                    }
                  >
                    {d.status}
                  </Badge>
                </td>
                <td>
                  {d.downloadable && (
                    <a href={`/api/proxy/applications/${encodeURIComponent(params.id)}/documents/${encodeURIComponent(d.itemId)}/file`}>
                      Download
                    </a>
                  )}
                </td>
                {canManageDocuments && (
                  <td>
                    {d.status === "Received" && (
                      <Button size="sm" disabled={documentBusy === d.itemId} onClick={() => verifySelected(d.itemId)}>
                        Verify
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {canManageDocuments && (
          <>
            <NativeSelect aria-label="Checklist item" value={uploadItemId} onChange={(e) => setUploadItemId(e.target.value)}>
              <NativeSelectOption value="">Choose an item…</NativeSelectOption>
              {data.documents
                .filter((d) => d.status === "Missing")
                .map((d) => (
                  <NativeSelectOption key={d.itemId} value={d.itemId}>
                    {d.label}
                  </NativeSelectOption>
                ))}
            </NativeSelect>
            <NativeSelect aria-label="File" value={uploadChoice} onChange={(e) => setUploadChoice(e.target.value as typeof uploadChoice)}>
              <NativeSelectOption value="">Select a file</NativeSelectOption>
              <NativeSelectOption value="ok">id_front.pdf · 2.4 MB</NativeSelectOption>
              <NativeSelectOption value="type">id_photo.heic · 3.1 MB</NativeSelectOption>
              <NativeSelectOption value="size">id_scan.pdf · 41 MB</NativeSelectOption>
            </NativeSelect>
            {uploadError && <p role="alert">{uploadError}</p>}
            <Button disabled={!!documentBusy} onClick={() => uploadSelected()}>
              Upload
            </Button>
          </>
        )}
      </Card>
      {(bankStatementPending || data.bankStatementAnalysis) && (
        <Card>
          <h2>Bank statement analysis</h2>
          {data.bankStatementAnalysis ? (
            <ul>
              <li>Estimated monthly salary credit: {formatPeso(data.bankStatementAnalysis.estimatedMonthlySalaryCredit)}</li>
              <li>Months of coverage: {data.bankStatementAnalysis.monthsOfCoverage}</li>
              <li>Recurring obligations: {formatPeso(data.bankStatementAnalysis.recurringObligations)}</li>
              <li>Average daily balance: {formatPeso(data.bankStatementAnalysis.averageDailyBalance)}</li>
              <li>Returned items: {data.bankStatementAnalysis.returnedItemsCount}</li>
              <li>Recommended amount: {formatPeso(data.bankStatementAnalysis.recommendedAmount)}</li>
            </ul>
          ) : canAnalyzeBankStatement ? (
            <>
              <p>A bank statement is requested. Upload it to run the analysis.</p>
              <NativeSelect aria-label="Bank statement file" value={bankStatementChoice} onChange={(e) => setBankStatementChoice(e.target.value)}>
                <NativeSelectOption value="">Select a file</NativeSelectOption>
                <NativeSelectOption value="ok">statement_3mo.pdf · 3.8 MB</NativeSelectOption>
                <NativeSelectOption value="type">statement.heic · 2.9 MB</NativeSelectOption>
                <NativeSelectOption value="size">statement_scan.pdf · 41 MB</NativeSelectOption>
              </NativeSelect>
              {bankStatementError && <p role="alert">{bankStatementError}</p>}
              <Button disabled={bankStatementBusy} onClick={() => analyzeBankStatementSelected()}>
                Upload and analyze
              </Button>
            </>
          ) : (
            <p>A bank statement is requested.</p>
          )}
        </Card>
      )}
      {data.borrowerProfile && (
        <Card>
          <h2>Bureau & relationship</h2>
          <ul>
            <li>Bureau score: {data.borrowerProfile.bureauScore}</li>
            <li>Trade lines: {data.borrowerProfile.tradeLines}</li>
            <li>Utilisation: {data.borrowerProfile.utilisationPct}%</li>
            <li>Delinquencies: {data.borrowerProfile.delinquencies}</li>
            <li>Deposit balance: {formatPeso(data.borrowerProfile.depositBalance)}</li>
            <li>Monthly inflows: {formatPeso(data.borrowerProfile.monthlyInflows)}</li>
            <li>Existing loans: {data.borrowerProfile.existingLoans}</li>
            <li>
              Government ID: {governmentId ?? data.borrowerProfile.governmentIdMasked}{" "}
              {governmentId === null && (
                <Button disabled={governmentIdBusy} onClick={() => revealGovernmentIdSelected()}>
                  Reveal
                </Button>
              )}
            </li>
          </ul>
          {governmentIdError && <p role="alert">{governmentIdError}</p>}
        </Card>
      )}
      <Card>
        <h2>Consent records</h2>
        <table>
          <thead>
            <tr>
              <th>Kind</th>
              <th>Captured at</th>
              <th>Terms version</th>
            </tr>
          </thead>
          <tbody>
            {data.consents.map((c, i) => (
              <tr key={i}>
                <td>{c.kind}</td>
                <td>{c.capturedAt}</td>
                <td>{c.termsVersion}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card>
        <h2>Activity history</h2>
        <p>{"Reflects the application's current state, not a full action log — an action later overwritten or cleared (for example, a pick once recommended, or a resolved information request) no longer appears here."}</p>
        <table>
          <thead>
            <tr>
              <th>What</th>
              <th>Who</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            {data.history.map((h, i) => (
              <tr key={i}>
                <td>{h.what}</td>
                <td>{h.who ?? "—"}</td>
                <td>{h.at}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <ConfirmDialog
        open={approveOpen}
        onOpenChange={setApproveOpen}
        title="Approve this application?"
        okLabel="Confirm approval"
        onConfirm={confirmApprove}
      >
        {approvePreview === null ? (
          <p>Calculating the monthly repayment…</p>
        ) : "error" in approvePreview ? (
          <p role="alert">{approvePreview.error}</p>
        ) : (
          <p>
            Monthly repayment: <b>{formatPeso(approvePreview.monthlyPayment)}</b>. The borrower will see this offer once confirmed.
          </p>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={recordOpen}
        onOpenChange={setRecordOpen}
        title={`Decision record · ${data.id}`}
        description="Immutable. Every input, version and outcome is stored so the decision can be reproduced later."
        okLabel="Close"
        noCancel
        onConfirm={() => undefined}
      >
        <div style={{ fontFamily: "monospace", fontSize: 12 }}>
          {[
            ["decision_id", `DR-${data.id.slice(0, 8)}-01`],
            ["outcome", decision.outcome],
            ["score", decision.score == null ? "not scored" : String(decision.score)],
            ["grade", decision.grade ?? "—"],
            ["bands", `decline below ${decision.bands.decline} · refer ${decision.bands.decline}–${decision.bands.approve - 1} · approve ${decision.bands.approve}+`],
            ["probability_of_default", decision.pd == null ? "—" : `${decision.pd}%`],
            ["rule_set", decision.ruleSetVersion],
            ["model", decision.modelVersion],
            ["inputs.product", decision.inputs.product],
            ["inputs.amount", formatPeso(decision.inputs.amount)],
            ["inputs.tenor", `${data.tenor} months`],
            ["inputs.age", `${decision.inputs.age} yrs`],
            ["inputs.declared_income", formatPeso(data.income)],
            ["inputs.bureau", decision.inputs.bureau],
            ["inputs.years_as_customer", String(decision.inputs.years)],
            ["inputs.dti", `${Math.round(decision.inputs.dti * 100)}%`],
            ["inputs.income_mismatch", `${Math.round(decision.inputs.mismatch * 100)}%`],
            ["inputs.sanctions_clear", String(!decision.inputs.sanctions)],
            ["inputs.no_default", String(!decision.inputs.defaulted)],
            ["rules", decision.rules.map((r) => `${r.id}:${{ p: "pass", f: "fail", w: "warn" }[r.res]}`).join(", ") || "—"],
            ["trigger", decision.trigger || "—"],
            ["recorded_at", data.decidedAt ?? data.createdAt],
          ].map(([k, v]) => (
            <div key={k} style={{ borderTop: "1px solid var(--border-soft, #e5e5e5)", padding: "6px 0" }}>
              <span style={{ color: "var(--muted-foreground, #666)" }}>{k}</span> = {v}
            </div>
          ))}
        </div>
      </ConfirmDialog>
    </>
  )
}
