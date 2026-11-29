import {
  auditLogListResponseSchema,
  type AuditLogListResponse,
} from "@aim-ready/contracts"

/*
 * Reads the real, tenant-wide audit trail from apps/api
 * (real-compliance-audit-screen) for the compliance role's own Audit log
 * screen - closes CMP-1's last gap: the screen read from the simulated
 * in-memory `@/mock` store even though a real, append-only `audit_log`
 * table was already being written by every real action across the app.
 *
 * Goes through the same-origin `/api/proxy/*` route, never apps/api
 * directly: the real bearer session token lives only in a server-side
 * HttpOnly cookie, never reachable from this client code (docs/adr/0011).
 */

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const UNAVAILABLE_ERROR = "We can't load the audit log right now. Try again shortly."
const SESSION_ERROR = "Your session has ended. Sign in again."

export async function getAuditLog(): Promise<Result<AuditLogListResponse>> {
  let res: Response
  try {
    res = await fetch("/api/proxy/audit-log")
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
  const parsed = auditLogListResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}
