"use client"

import {
  acceptOfferResponseSchema,
  applicationDraftResponseSchema,
  borrowerApplicationListResponseSchema,
  borrowerDisclosureResponseSchema,
  estimateResponseSchema,
  loanViewResponseSchema,
  signDocumentsResponseSchema,
  type AcceptOfferResponse,
  type ApplicationDraftResponse,
  type BorrowerApplicationListItem,
  type BorrowerDisclosureResponse,
  type EstimateRequest,
  type EstimateResponse,
  type LoanViewResponse,
  type SaveApplicationDraftRequest,
  type SignDocumentsResponse,
} from "@aim-ready/contracts"

import { SESSION_COOKIE } from "@/mock"
import { API_BASE_URL } from "@/mock/config"

/*
 * Reads the borrower's own real applications from apps/api
 * (borrower-real-application-status) - distinct from `mock/actions.ts`,
 * which drives the fully-simulated post-apply experience. Kept in `lib/`,
 * apps/web's existing home for non-simulated, infrastructure-level code
 * (`session-token.ts`, `env.ts`), rather than mixed into that monolithic
 * simulated module.
 */

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const UNAVAILABLE_ERROR = "We can't load your applications right now. Try again shortly."
const DISCLOSURE_UNAVAILABLE_ERROR = "We can't load your loan terms right now. Try again shortly."
const LOAN_UNAVAILABLE_ERROR = "We can't load your loan right now. Try again shortly."
const OFFER_UNAVAILABLE_ERROR = "We couldn't accept your offer right now. Try again shortly."
const SIGN_UNAVAILABLE_ERROR = "We couldn't sign your documents right now. Try again shortly."
const SESSION_ERROR = "Your session has ended. Sign in again."
const ESTIMATE_UNAVAILABLE_ERROR = "We can't estimate your payment right now. Try again shortly."
const DRAFT_UNAVAILABLE_ERROR = "We couldn't save your progress. Try again shortly."

export function getSessionToken(): string | null {
  if (typeof document === "undefined") return null
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${SESSION_COOKIE}=`))
  return hit ? decodeURIComponent(hit.slice(SESSION_COOKIE.length + 1)) : null
}

export async function listMyApplications(): Promise<Result<BorrowerApplicationListItem[]>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/mine`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }

  const parsed = borrowerApplicationListResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function getDisclosure(id: string): Promise<Result<BorrowerDisclosureResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/disclosure`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: DISCLOSURE_UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: DISCLOSURE_UNAVAILABLE_ERROR }
  }

  const parsed = borrowerDisclosureResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: DISCLOSURE_UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

/** SS-3's real loan view - the account/schedule/transactions, and disclosure-computed release details, for a borrower's own `Disbursed`-stage application. */
export async function getLoan(id: string): Promise<Result<LoanViewResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/loan`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: LOAN_UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: LOAN_UNAVAILABLE_ERROR }
  }

  const parsed = loanViewResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: LOAN_UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

/** Borrower accepts their own `Offer`-stage application's terms (DOC-4). */
export async function acceptOffer(id: string, acknowledged: boolean): Promise<Result<AcceptOfferResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/accept-offer`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ acknowledged }),
    })
    if (!res.ok) return { ok: false, error: OFFER_UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: OFFER_UNAVAILABLE_ERROR }
  }

  const parsed = acceptOfferResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: OFFER_UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

/** INT-1's real pre-application calculator - stateless, unauthenticated, no session required. */
export async function estimate(req: EstimateRequest): Promise<Result<EstimateResponse>> {
  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/calculator/estimate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    })
    if (!res.ok) return { ok: false, error: ESTIMATE_UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: ESTIMATE_UNAVAILABLE_ERROR }
  }

  const parsed = estimateResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: ESTIMATE_UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

/** INT-1's real draft save/resume - autosaves the apply form's in-progress state. */
export async function saveDraft(
  product: string,
  fields: SaveApplicationDraftRequest,
): Promise<Result<ApplicationDraftResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/draft/${encodeURIComponent(product)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(fields),
    })
    if (!res.ok) return { ok: false, error: DRAFT_UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: DRAFT_UNAVAILABLE_ERROR }
  }

  const parsed = applicationDraftResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: DRAFT_UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

/** Resumes the caller's own saved draft for `product`, if one exists and hasn't expired. */
export async function getDraft(product: string): Promise<Result<ApplicationDraftResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/draft/${encodeURIComponent(product)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: DRAFT_UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: DRAFT_UNAVAILABLE_ERROR }
  }

  const parsed = applicationDraftResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: DRAFT_UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

/** SIMULATED e-signature: signs every currently pending closing document at once (DOC-4). */
export async function signDocuments(id: string, typedName: string, agree: boolean): Promise<Result<SignDocumentsResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/applications/${encodeURIComponent(id)}/sign-documents`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ typedName, agree }),
    })
    if (!res.ok) return { ok: false, error: SIGN_UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: SIGN_UNAVAILABLE_ERROR }
  }

  const parsed = signDocumentsResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: SIGN_UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}
