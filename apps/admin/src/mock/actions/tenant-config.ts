import {
  tenantConfigResponseSchema,
  updateTenantConfigRequestSchema,
  type TenantConfigResponse,
  type UpdateTenantConfigRequest,
} from "@aim-ready/contracts"

/*
 * Reads and toggles the real, tenant-scoped kill switch / bureau-down flags
 * from apps/api (decisioning-recommendation-and-overrides) - the first real
 * (non-simulated) admin-console screen beyond sign-in, kept separate from
 * the existing simulated /config/decisioning screen.
 *
 * Goes through the same-origin `/api/proxy/*` route, never apps/api
 * directly: the real bearer session token lives only in a server-side
 * HttpOnly cookie, never reachable from this client code (docs/adr/0011). A
 * 401 from the proxy means the HttpOnly cookie is missing or expired.
 */

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const UNAVAILABLE_ERROR = "We can't load decisioning controls right now. Try again shortly."
const SESSION_ERROR = "Your session has ended. Sign in again."

export async function getTenantConfig(): Promise<Result<TenantConfigResponse>> {
  let res: Response
  try {
    res = await fetch("/api/proxy/tenant-config")
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  if (res.status === 401) return { ok: false, error: SESSION_ERROR }
  if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
  const body = await res.json()
  const parsed = tenantConfigResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}

export async function updateTenantConfig(
  patch: UpdateTenantConfigRequest,
): Promise<Result<TenantConfigResponse>> {
  const requestParsed = updateTenantConfigRequestSchema.safeParse(patch)
  if (!requestParsed.success) return { ok: false, error: UNAVAILABLE_ERROR }

  let res: Response
  try {
    res = await fetch("/api/proxy/tenant-config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestParsed.data),
    })
  } catch {
    return { ok: false, error: UNAVAILABLE_ERROR }
  }
  if (res.status === 401) return { ok: false, error: SESSION_ERROR }
  if (!res.ok) return { ok: false, error: UNAVAILABLE_ERROR }
  const body = await res.json()
  const parsed = tenantConfigResponseSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: UNAVAILABLE_ERROR }
  return { ok: true, data: parsed.data }
}
