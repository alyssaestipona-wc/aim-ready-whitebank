import { Column, Entity, PrimaryColumn } from 'typeorm';

import type { BureauFile } from '@aim-ready/core';

/**
 * Decision-pipeline inputs that aren't collected on the apply form and so
 * come from the borrower's own seeded record instead - sourced from the
 * authenticated session, never trusted from client input (closing a gap
 * the old client-side pipeline always had: it read these from its own
 * local fixture, which a user could never tamper with via the form, but a
 * real server must source them itself rather than accept them in the
 * request body). The one exception is `age` at registration time
 * (`AuthService.register()`): it's genuinely self-reported there, since no
 * session exists yet to source it from - every other field is still a
 * simulated eKYC/bureau/AML output (`simulateNewBorrowerProfile`), never
 * client input.
 */
@Entity({ name: 'borrower_profiles' })
export class BorrowerProfileEntity {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'tenant_id' })
  tenantId!: string;

  @Column()
  age!: number;

  @Column({ type: 'varchar' })
  bureau!: BureauFile;

  @Column({ name: 'years_as_customer' })
  yearsAsCustomer!: number;

  @Column()
  stable!: boolean;

  @Column({ default: false })
  sanctions!: boolean;

  @Column({ default: false })
  defaulted!: boolean;

  /** Bureau credit score, 300-850 scale. WF-4's bureau-detail data. */
  @Column({ name: 'bureau_score' })
  bureauScore!: number;

  @Column({ name: 'trade_lines' })
  tradeLines!: number;

  /** Percent, 0-100. */
  @Column({ name: 'utilisation_pct' })
  utilisationPct!: number;

  @Column()
  delinquencies!: number;

  /** Centavos (integer minor units), per AGENTS.md's money rule. WF-4's internal-relationship data. */
  @Column({ name: 'deposit_balance' })
  depositBalance!: number;

  /** Centavos (integer minor units), per AGENTS.md's money rule. */
  @Column({ name: 'monthly_inflows' })
  monthlyInflows!: number;

  @Column({ name: 'existing_loans' })
  existingLoans!: number;

  /**
   * Simulated, deterministic 12-digit value (see `simulateGovernmentIdNumber`
   * in `@aim-ready/core`) - no real document OCR exists anywhere in this
   * system. Masked by default wherever this entity is read for staff
   * display; revealed only through a dedicated, audit-logged action.
   */
  @Column({ name: 'government_id_number' })
  governmentIdNumber!: string;
}
