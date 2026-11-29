const IDENTITY_COOKIE = "wbl_borrower_identity"

/*
 * Non-secret, client-readable companion to the real (HttpOnly,
 * server-only) session cookie: just the signed-in borrower's email, for
 * "Signed in as ..." display. Never carries the bearer token itself -
 * `apps/web`'s real auth boundary is the HttpOnly `wbl_borrower_session`
 * cookie set by `api/auth/login`/`api/auth/register`, verified server-side
 * by `src/proxy.ts` and `api/proxy/[...path]`.
 */
export function setIdentityCookie(email: string | null) {
  if (typeof document === "undefined") return
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : ""
  document.cookie = email
    ? `${IDENTITY_COOKIE}=${encodeURIComponent(email)}; path=/; SameSite=Lax${secure}`
    : `${IDENTITY_COOKIE}=; path=/; max-age=0; SameSite=Lax${secure}`
}

export function getSignedInEmail(): string | null {
  if (typeof document === "undefined") return null
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${IDENTITY_COOKIE}=`))
  return hit ? decodeURIComponent(hit.slice(IDENTITY_COOKIE.length + 1)) : null
}
