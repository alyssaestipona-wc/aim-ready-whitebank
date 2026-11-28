import {
  approvalAuthorityResponseSchema,
  type ApprovalAuthorityResponse,
} from "@aim-ready/contracts"

import { API_BASE_URL } from "../constants"
import { getSessionToken } from "../session"

/*
 * Reads the real, tenant-configured delegated-authority limit from
 * apps/api (configurable-approval-matrix) - a narrower, staff-readable
 * view of what apps/admin's own decisioning-controls screen can edit.
 */

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const UNAVAILABLE_ERROR = "We can't load the delegated-authority limit right now. Try again shortly."
const SESSION_ERROR = "Your session has ended. Sign in again."

export async function getApprovalAuthority(): Promise<Result<ApprovalAuthorityResponse>> {
  const token = getSessionToken()
  if (!token) return { ok: false, error: SESSION_ERROR }

  let body: unknown
  try {
    const res = await fetch(`${API_BASE_URL}/tenant-config/approval-authority`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = approvalAuthorityResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}
