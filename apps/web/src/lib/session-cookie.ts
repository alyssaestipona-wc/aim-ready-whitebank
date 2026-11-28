import { SESSION_COOKIE } from "@/mock/config"

/** Shared by `mock/actions.ts`'s simulated sign-in/out and `lib/auth.ts`'s real register - the session cookie itself is real either way. */
export function setSessionCookie(value: string | null) {
  if (typeof document === "undefined") return
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : ""
  document.cookie = value
    ? `${SESSION_COOKIE}=${encodeURIComponent(value)}; path=/; SameSite=Lax${secure}`
    : `${SESSION_COOKIE}=; path=/; max-age=0; SameSite=Lax${secure}`
}
