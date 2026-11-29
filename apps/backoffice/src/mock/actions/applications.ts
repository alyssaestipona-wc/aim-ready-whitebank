import {
  analyzeBankStatementResponseSchema,
  approvalsSummarySchema,
  approvePreviewResponseSchema,
  bookingChecklistResponseSchema,
  bookingExceptionListResponseSchema,
  bookingReconciliationResponseSchema,
  checkBookingResponseSchema,
  consentRecordsResponseSchema,
  createApplicationResponseSchema,
  createBranchApplicationRequestSchema,
  decideApplicationRequestSchema,
  decideApplicationResponseSchema,
  governmentIdResponseSchema,
  pickApplicationResponseSchema,
  queueCountsSchema,
  recommendApplicationRequestSchema,
  recommendApplicationResponseSchema,
  requestInfoRequestSchema,
  requestInfoResponseSchema,
  resendSignatureRequestResponseSchema,
  resolveInfoResponseSchema,
  returnToOfficerResponseSchema,
  segregationOfDutiesResponseSchema,
  signingQueueResponseSchema,
  staffApplicationDetailSchema,
  staffApplicationListResponseSchema,
  submitBookingRequestSchema,
  submitBookingResponseSchema,
  uploadDocumentResponseSchema,
  verifyDocumentResponseSchema,
  type AnalyzeBankStatementResponse,
  type ApprovalsSummaryResponse,
  type ApprovePreviewResponse,
  type BookingChecklistResponse,
  type BookingExceptionListResponse,
  type BookingReconciliationResponse,
  type CheckBookingResponse,
  type ConsentRecordsResponse,
  type CreateApplicationResponse,
  type CreateBranchApplicationRequest,
  type DecideApplicationRequest,
  type DecideApplicationResponse,
  type GovernmentIdResponse,
  type PickApplicationResponse,
  type QueueCounts,
  type RecommendApplicationRequest,
  type RecommendApplicationResponse,
  type RequestInfoRequest,
  type RequestInfoResponse,
  type ResolveInfoResponse,
  type ReturnToOfficerResponse,
  type SegregationOfDutiesResponse,
  type SigningQueueResponse,
  type StaffApplicationDetail,
  type StaffApplicationListItem,
  type SubmitBookingRequest,
  type SubmitBookingResponse,
  type UploadDocumentResponse,
  type VerifyDocumentResponse,
} from "@aim-ready/contracts"

/*
 * Reads real applications from apps/api (real-application-intake) for the
 * new read-only "live applications" screen - not the console's simulated
 * work queues/case detail, which keep driving the in-memory mock store.
 *
 * Every call below goes through the same-origin `/api/proxy/*` route
 * (`app/api/proxy/[...path]/route.ts`), never apps/api directly: the real
 * bearer session token lives only in a server-side HttpOnly cookie, never
 * reachable from this client code (fixes the whole-app bug scan's "session
 * token stealable via XSS" finding - see docs/adr/0011). A 401 from the
 * proxy means the HttpOnly cookie is missing or expired, and is the one
 * reliable signal for "sign in again".
 */

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const UNAVAILABLE_ERROR = "We can't load applications right now. Try again shortly."
const SESSION_ERROR = "Your session has ended. Sign in again."

type ProxyResult = { ok: true; body: unknown } | { ok: false; sessionEnded: boolean }

async function proxyFetch(path: string, init?: RequestInit): Promise<ProxyResult> {
  let res: Response
  try {
    res = await fetch(`/api/proxy${path}`, init)
  } catch {
    return { ok: false, sessionEnded: false }
  }
  if (res.status === 401) return { ok: false, sessionEnded: true }
  if (!res.ok) return { ok: false, sessionEnded: false }
  try {
    return { ok: true, body: await res.json() }
  } catch {
    return { ok: false, sessionEnded: false }
  }
}

export async function listApplications(
  filters: { stage?: string; product?: string; queue?: "mine" | "team" | "unassigned" } = {},
): Promise<Result<StaffApplicationListItem[]>> {
  const params = new URLSearchParams()
  if (filters.stage) params.set("stage", filters.stage)
  if (filters.product) params.set("product", filters.product)
  if (filters.queue) params.set("queue", filters.queue)
  const qs = params.toString()

  const r = await proxyFetch(`/applications${qs ? `?${qs}` : ""}`)
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = staffApplicationListResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function getQueueCounts(): Promise<Result<QueueCounts>> {
  const r = await proxyFetch("/applications/queue-counts")
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = queueCountsSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function getApplication(id: string): Promise<Result<StaffApplicationDetail>> {
  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}`)
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = staffApplicationDetailSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function revealGovernmentId(id: string): Promise<Result<GovernmentIdResponse>> {
  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/government-id`)
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = governmentIdResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function decideApplication(
  id: string,
  dto: DecideApplicationRequest,
): Promise<Result<DecideApplicationResponse>> {
  const requestParsed = decideApplicationRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/decide`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestParsed.data),
  })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = decideApplicationResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  // A business refusal (e.g. above authority, bad reason code) isn't a
  // fetch/schema failure - surface its own message, not the generic one.
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function pickApplication(id: string): Promise<Result<PickApplicationResponse>> {
  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/pick`, { method: "PATCH" })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = pickApplicationResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function requestInfo(
  id: string,
  dto: RequestInfoRequest,
): Promise<Result<RequestInfoResponse>> {
  const requestParsed = requestInfoRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/request-info`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestParsed.data),
  })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = requestInfoResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function recommendApplication(
  id: string,
  dto: RecommendApplicationRequest,
): Promise<Result<RecommendApplicationResponse>> {
  const requestParsed = recommendApplicationRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/recommend`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestParsed.data),
  })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = recommendApplicationResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function returnToOfficer(id: string): Promise<Result<ReturnToOfficerResponse>> {
  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/return`, { method: "PATCH" })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = returnToOfficerResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function uploadDocument(
  id: string,
  dto: { itemId: string; fileName: string; sizeBytes: number; mimeType: string },
): Promise<Result<UploadDocumentResponse>> {
  const form = new FormData()
  form.append("itemId", dto.itemId)
  form.append("file", syntheticFile(dto.fileName, dto.sizeBytes, dto.mimeType))

  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/documents`, {
    method: "POST",
    body: form,
  })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = uploadDocumentResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

/**
 * Builds a real `File` of exactly the chosen size/type/name, filled with a
 * deterministic, repeating, clearly-labeled synthetic byte pattern - the
 * canned `UPLOAD_CHOICES`/`BANK_STATEMENT_CHOICES` dropdown's own
 * "ok / wrong type / too big" choices stay a deliberate UX shortcut (not a
 * real file picker), but what travels to apps/api and lands in real
 * storage is now a genuine file, not just asserted metadata (fixes the
 * whole-app bug scan's "no real file storage exists anywhere" finding).
 */
function syntheticFile(fileName: string, sizeBytes: number, mimeType: string): File {
  const pattern = "WHITEBANK-LENDING-SIMULATED-DOCUMENT-BYTES-"
  const repeated = pattern.repeat(Math.max(1, Math.ceil(sizeBytes / pattern.length)))
  return new File([repeated.slice(0, sizeBytes)], fileName, { type: mimeType })
}

export async function verifyDocument(id: string, itemId: string): Promise<Result<VerifyDocumentResponse>> {
  const r = await proxyFetch(
    `/applications/${encodeURIComponent(id)}/documents/${encodeURIComponent(itemId)}/verify`,
    { method: "PATCH" },
  )
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = verifyDocumentResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function analyzeBankStatement(
  id: string,
  dto: { fileName: string; sizeBytes: number; mimeType: string },
): Promise<Result<AnalyzeBankStatementResponse>> {
  const form = new FormData()
  form.append("file", syntheticFile(dto.fileName, dto.sizeBytes, dto.mimeType))

  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/analyze-bank-statement`, {
    method: "POST",
    body: form,
  })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = analyzeBankStatementResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function getApprovalsSummary(): Promise<Result<ApprovalsSummaryResponse>> {
  const r = await proxyFetch("/applications/approvals-summary")
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = approvalsSummarySchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function getSegregationOfDuties(): Promise<Result<SegregationOfDutiesResponse>> {
  const r = await proxyFetch("/applications/segregation-of-duties")
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = segregationOfDutiesResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function getConsentRecords(filters: { kind?: string; search?: string } = {}): Promise<Result<ConsentRecordsResponse>> {
  const params = new URLSearchParams()
  if (filters.kind) params.set("kind", filters.kind)
  if (filters.search) params.set("search", filters.search)
  const qs = params.toString()

  const r = await proxyFetch(`/applications/consent-records${qs ? `?${qs}` : ""}`)
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = consentRecordsResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function previewApproval(id: string): Promise<Result<ApprovePreviewResponse>> {
  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/approve-preview`)
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = approvePreviewResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function getBookingChecklist(id: string): Promise<Result<BookingChecklistResponse>> {
  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/booking-checklist`)
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = bookingChecklistResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function resolveInfo(id: string): Promise<Result<ResolveInfoResponse>> {
  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/resolve-info`, { method: "PATCH" })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = resolveInfoResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function submitBranchApplication(
  dto: CreateBranchApplicationRequest,
): Promise<Result<CreateApplicationResponse>> {
  const requestParsed = createBranchApplicationRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  const r = await proxyFetch("/applications/branch-assisted", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestParsed.data),
  })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = createApplicationResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function submitBooking(
  id: string,
  dto: SubmitBookingRequest,
): Promise<Result<SubmitBookingResponse>> {
  const requestParsed = submitBookingRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/submit-booking`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestParsed.data),
  })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = submitBookingResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function checkBooking(id: string): Promise<Result<CheckBookingResponse>> {
  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/check-booking`, { method: "PATCH" })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = checkBookingResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function listBookingExceptions(): Promise<Result<BookingExceptionListResponse>> {
  const r = await proxyFetch("/applications/booking-exceptions")
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = bookingExceptionListResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function getBookingReconciliation(): Promise<Result<BookingReconciliationResponse>> {
  const r = await proxyFetch("/applications/booking-reconciliation")
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = bookingReconciliationResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

/** DOC-4's real "Documents and signing" status screen. */
export async function getSigningQueue(): Promise<Result<SigningQueueResponse>> {
  const r = await proxyFetch("/applications/signing-queue")
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = signingQueueResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

/**
 * Logs a follow-up on an unsigned closing document - there's no real
 * e-signature provider behind this build to actually resend a
 * notification through, so this just records that staff asked to nudge
 * the borrower (see apps/api's own disclosure on `resendSignatureRequest()`).
 */
export async function resendSignatureRequest(id: string, itemId: string): Promise<Result<{ remindedAt: string }>> {
  const r = await proxyFetch(`/applications/${encodeURIComponent(id)}/documents/${encodeURIComponent(itemId)}/resend`, { method: "PATCH" })
  if (!r.ok) return { ok: false, error: r.sessionEnded ? SESSION_ERROR : UNAVAILABLE_ERROR }
  const parsed = resendSignatureRequestResponseSchema.safeParse(r.body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: { remindedAt: parsed.data.remindedAt } }
}
