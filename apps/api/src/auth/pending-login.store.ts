import { randomInt, randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import type { AppScope, Role } from '@aim-ready/contracts';

const PENDING_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export interface PendingLoginClaims {
  sub: string;
  tenantId: string;
  appScope: AppScope;
  role: Role;
  email: string;
}

interface PendingLoginEntry extends PendingLoginClaims {
  code: string;
  attempts: number;
  expiresAt: number;
}

/**
 * Server-side store for the staff/admin two-step login's verification code.
 * The code never leaves this process: `AuthService.login()` hands the
 * client only an opaque `pendingId` (carried inside the signed
 * pendingToken), and `verify-code` looks the code up here by that id. A
 * token holder can never decode the code back out of the token itself,
 * unlike the previous design that embedded `code` as a JWT claim.
 *
 * In-memory and per-process, matching this build's single-instance
 * deployment - a 5-minute TTL makes a process restart mid-login equivalent
 * to the code simply expiring, not a correctness issue.
 */
@Injectable()
export class PendingLoginStore {
  private readonly entries = new Map<string, PendingLoginEntry>();

  create(claims: PendingLoginClaims): { pendingId: string; code: string } {
    this.sweep();
    const pendingId = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    this.entries.set(pendingId, {
      ...claims,
      code,
      attempts: 0,
      expiresAt: Date.now() + PENDING_TTL_MS,
    });
    return { pendingId, code };
  }

  /**
   * Single-use: a correct code consumes and deletes the entry. An
   * incorrect code counts against the attempt limit; exceeding it
   * invalidates the entry early so the code can't be brute-forced across
   * its full 5-minute window. Returns null for any failure (unknown id,
   * expired, attempts exhausted, or wrong code) - callers must not
   * distinguish these from one another, to avoid leaking which case applied.
   */
  consume(pendingId: string, code: string): PendingLoginClaims | null {
    const entry = this.entries.get(pendingId);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      this.entries.delete(pendingId);
      return null;
    }
    if (entry.code !== code.trim()) {
      entry.attempts += 1;
      if (entry.attempts >= MAX_ATTEMPTS) this.entries.delete(pendingId);
      return null;
    }
    this.entries.delete(pendingId);
    return {
      sub: entry.sub,
      tenantId: entry.tenantId,
      appScope: entry.appScope,
      role: entry.role,
      email: entry.email,
    };
  }

  private sweep(): void {
    const now = Date.now();
    for (const [id, entry] of this.entries) {
      if (now >= entry.expiresAt) this.entries.delete(id);
    }
  }
}
