import {
  analyzeBankStatementRequestSchema,
  analyzeBankStatementResponseSchema,
  approvalsSummarySchema,
  approvePreviewResponseSchema,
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
  recommendApplicationRequestSchema,
  recommendApplicationResponseSchema,
  requestInfoRequestSchema,
  requestInfoResponseSchema,
  resolveInfoResponseSchema,
  returnToOfficerResponseSchema,
  segregationOfDutiesResponseSchema,
  staffApplicationDetailSchema,
  staffApplicationListResponseSchema,
  submitBookingRequestSchema,
  submitBookingResponseSchema,
  uploadDocumentRequestSchema,
  uploadDocumentResponseSchema,
  verifyDocumentResponseSchema,
  type AnalyzeBankStatementRequest,
  type AnalyzeBankStatementResponse,
  type ApprovalsSummaryResponse,
  type ApprovePreviewResponse,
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
  type RecommendApplicationRequest,
  type RecommendApplicationResponse,
  type RequestInfoRequest,
  type RequestInfoResponse,
  type ResolveInfoResponse,
  type ReturnToOfficerResponse,
  type SegregationOfDutiesResponse,
  type StaffApplicationDetail,
  type StaffApplicationListItem,
  type SubmitBookingRequest,
  type SubmitBookingResponse,
  type UploadDocumentRequest,
  type UploadDocumentResponse,
  type VerifyDocumentResponse,
} from "@aim-ready/contracts"

import { API_BASE_URL } from "../constants"
import { getSessionToken } from "../session"

/*
 * Reads real applications from apps/api (real-application-intake) for the
 * new read-only "live applications" screen - not the console's simulated
 * work queues/case detail, which keep driving the in-memory mock store.
 * This is the one place in apps/backoffice that calls fetch() with a real
 * session token, mirroring apps/web's submitApplication()/getSessionToken().
 */

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const UNAVAILABLE_ERROR = "We can't load applications right now. Try again shortly."
const SESSION_ERROR = "Your session has ended. Sign in again."

export async function listApplications(
  filters: { stage?: string; product?: string; queue?: "mine" | "unassigned" } = {},
): Promise<Result<StaffApplicationListItem[]>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }
  const params = new URLSearchParams()
  if (filters.stage) params.set("stage", filters.stage)
  if (filters.product) params.set("product", filters.product)
  if (filters.queue) params.set("queue", filters.queue)
  const qs = params.toString()

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications${qs ? `?${qs}` : ""}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = staffApplicationListResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function getApplication(id: string): Promise<Result<StaffApplicationDetail>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = staffApplicationDetailSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function revealGovernmentId(id: string): Promise<Result<GovernmentIdResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/government-id`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = governmentIdResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function decideApplication(
  id: string,
  dto: DecideApplicationRequest,
): Promise<Result<DecideApplicationResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }
  const requestParsed = decideApplicationRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  const request = requestParsed.data

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/decide`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(request),
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = decideApplicationResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  // A business refusal (e.g. above authority, bad reason code) isn't a
  // fetch/schema failure - surface its own message, not the generic one.
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function pickApplication(id: string): Promise<Result<PickApplicationResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/pick`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = pickApplicationResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function requestInfo(
  id: string,
  dto: RequestInfoRequest,
): Promise<Result<RequestInfoResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }
  const requestParsed = requestInfoRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/request-info`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(requestParsed.data),
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = requestInfoResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function recommendApplication(
  id: string,
  dto: RecommendApplicationRequest,
): Promise<Result<RecommendApplicationResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }
  const requestParsed = recommendApplicationRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/recommend`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(requestParsed.data),
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = recommendApplicationResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function returnToOfficer(id: string): Promise<Result<ReturnToOfficerResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/return`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = returnToOfficerResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function uploadDocument(
  id: string,
  dto: UploadDocumentRequest,
): Promise<Result<UploadDocumentResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }
  const requestParsed = uploadDocumentRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(requestParsed.data),
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = uploadDocumentResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function verifyDocument(id: string, itemId: string): Promise<Result<VerifyDocumentResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(
      `${API_BASE_URL}/applications/${encodeURIComponent(id)}/documents/${encodeURIComponent(itemId)}/verify`,
      { method: "PATCH", headers: { Authorization: `Bearer ${token}` } },
    )
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = verifyDocumentResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function analyzeBankStatement(
  id: string,
  dto: AnalyzeBankStatementRequest,
): Promise<Result<AnalyzeBankStatementResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }
  const requestParsed = analyzeBankStatementRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/analyze-bank-statement`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(requestParsed.data),
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = analyzeBankStatementResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function getApprovalsSummary(): Promise<Result<ApprovalsSummaryResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/approvals-summary`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = approvalsSummarySchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function getSegregationOfDuties(): Promise<Result<SegregationOfDutiesResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/segregation-of-duties`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = segregationOfDutiesResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function getConsentRecords(filters: { kind?: string; search?: string } = {}): Promise<Result<ConsentRecordsResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  const params = new URLSearchParams()
  if (filters.kind) params.set("kind", filters.kind)
  if (filters.search) params.set("search", filters.search)
  const qs = params.toString()

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/consent-records${qs ? `?${qs}` : ""}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = consentRecordsResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function previewApproval(id: string): Promise<Result<ApprovePreviewResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/approve-preview`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = approvePreviewResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function resolveInfo(id: string): Promise<Result<ResolveInfoResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/resolve-info`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = resolveInfoResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function submitBranchApplication(
  dto: CreateBranchApplicationRequest,
): Promise<Result<CreateApplicationResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }
  const requestParsed = createBranchApplicationRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/branch-assisted`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(requestParsed.data),
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = createApplicationResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function submitBooking(
  id: string,
  dto: SubmitBookingRequest,
): Promise<Result<SubmitBookingResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }
  const requestParsed = submitBookingRequestSchema.safeParse(dto)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/submit-booking`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(requestParsed.data),
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = submitBookingResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function checkBooking(id: string): Promise<Result<CheckBookingResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/check-booking`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = checkBookingResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  if (!parsed.data.ok) return { ok: false, error: parsed.data.error }
  return { ok: true, data: parsed.data }
}

export async function listBookingExceptions(): Promise<Result<BookingExceptionListResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/booking-exceptions`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = bookingExceptionListResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function getBookingReconciliation(): Promise<Result<BookingReconciliationResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/booking-reconciliation`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = bookingReconciliationResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}
