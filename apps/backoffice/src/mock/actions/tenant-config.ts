import {
  approvalAuthorityResponseSchema,
  type ApprovalAuthorityResponse,
} from "@aim-ready/contracts"

/*
 * Reads the real, tenant-configured delegated-authority limit from
 * apps/api (configurable-approval-matrix) - a narrower, staff-readable
 * view of what apps/admin's own decisioning-controls screen can edit.
 *
 * Goes through the same-origin `/api/proxy/*` route, never apps/api
 * directly: the real bearer session token lives only in a server-side
 * HttpOnly cookie, never reachable from this client code (docs/adr/0011).
 */

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const UNAVAILABLE_ERROR = "We can't load the delegated-authority limit right now. Try again shortly."
const SESSION_ERROR = "Your session has ended. Sign in again."

export async function getApprovalAuthority(): Promise<Result<ApprovalAuthorityResponse>> {
  let res: Response
  try {
    res = await fetch("/api/proxy/tenant-config/approval-authority")
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  if (res.status === 401) return { ok: false, error: SESSION_ERROR }
  if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }

  let body: unknown
  try {
    body = await res.json()
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  const parsed = approvalAuthorityResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}
