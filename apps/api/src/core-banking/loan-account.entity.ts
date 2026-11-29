import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import type { Grade } from '@aim-ready/core';

export type LoanAccountStatus = 'Active';

/**
 * The simulated core-banking system's loan account - the system of record
 * once an application is booked (P2). One row per application, created by
 * `CoreBankingService.createAccount()`; never written to afterward except
 * by a future epic's own real repayment-posting logic (out of scope here -
 * see design.md's non-goals). Balance/schedule/transactions are always
 * computed live from these stored terms, never persisted separately.
 */
@Entity({ name: 'loan_account' })
@Index(['tenantId', 'applicationId'], { unique: true })
export class LoanAccountEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id' })
  tenantId!: string;

  /**
   * No `ManyToOne`/FK constraint - this codebase stores cross-entity
   * references as plain ids everywhere (e.g. `audit_log.actor_id`), never
   * a TypeORM relation.
   */
  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @Column({ name: 'loan_no' })
  loanNo!: string;

  /** Centavos (integer minor units), per AGENTS.md's money rule. */
  @Column({ type: 'integer' })
  principal!: number;

  @Column()
  tenor!: number;

  @Column({ type: 'varchar' })
  grade!: Grade;

  /** Centavos. Precomputed at creation for quick reference; schedule/transactions are still recomputed live on every read, never served from this column alone. */
  @Column({ name: 'monthly_payment', type: 'integer' })
  monthlyPayment!: number;

  /**
   * One or two resolved disbursement destinations - see
   * `real-disbursement-destination-config`'s design.md. Each entry is
   * `{type, ref, label, amount}`; a `borrower_account` entry's `ref` is a
   * simulated, deterministic placeholder (e.g. `SIM-{borrowerId}`) - no
   * real captured bank-account number exists anywhere in this system.
   * Resolved and stored once at creation, never recomputed on read.
   */
  @Column({ type: 'jsonb' })
  disbursements!: Array<{
    type: 'borrower_account' | 'third_party';
    ref: string;
    label: string;
    amount: number;
  }>;

  @Column({ type: 'varchar' })
  status!: LoanAccountStatus;

  @Column({ name: 'disbursed_at', type: 'timestamptz' })
  disbursedAt!: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
