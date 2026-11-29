import type { BankStatementAnalysis, DecisionRecord } from '@aim-ready/core';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type ApplicationStage =
  | 'Review'
  | 'Info requested'
  | 'Approval'
  | 'Offer'
  | 'Documentation'
  | 'Booking'
  | 'Pending checker'
  | 'Declined'
  | 'Disbursed'
  | 'Withdrawn';

/**
 * Written once by `submitBooking()` and updated by `checkBooking()` - the
 * maker-checker booking workflow's own small state, same jsonb-column
 * convention as `recommendation`/`documents`/`bankStatementAnalysis`. Not a
 * loan account (that lives in the separate `core-banking` capability) -
 * just the idempotency key, who submitted it, and the last simulated
 * failure reason, if any.
 */
export type BookingState = {
  idempotencyKey: string;
  submittedBy: string;
  submittedAt: string;
  lastFailureReason: string | null;
  /** Count of failed `checkBooking()` attempts (BKG-4), carried forward across resubmission - never reset on retry. */
  attempts: number;
};

/**
 * The owning officer's recommendation on a `Review`-stage application,
 * written once by `recommend()` and read by `decide()`/`returnToOfficer()` -
 * frozen the same way `decision` is, never edited in place.
 */
export type Recommendation = {
  by: string;
  decision: 'approve' | 'counter' | 'decline';
  amount: number;
  tenor: number;
  reasonCode: string | null;
  overrideLevel: 'above' | 'below' | null;
  note: string | null;
  recommendedAt: string;
};

/**
 * One uploaded document against a checklist item. An item with no entry
 * here is `Missing` - computed on read, never stored, same as the rest of
 * the checklist. See `requiredDocumentItems()` in `policy.ts` and
 * `ApplicationsService.checklistFor()`.
 *
 * `'Sent for signature'`/`'Signed'`/`'Acknowledged'` are the closing-document
 * states `acceptOffer()`/`signClosingDocuments()` write (see
 * `requiredClosingDocumentItems()` in `policy.ts`) - these are real,
 * bank-generated PDFs (`DocumentTemplateService`), not borrower uploads;
 * `signClosingDocuments()` additionally applies a real signature to the
 * loan agreement and promissory note (`DocumentSigningService`).
 *
 * `storageKey` points at the real stored file bytes
 * (`DocumentStorageService`) - `null` only for a row written before this
 * field existed (`documents` is an untyped jsonb column, so this is a pure
 * additive application-level change, no migration/backfill - see
 * design.md of `real-document-generation-and-storage`). Every item this
 * codebase writes going forward always sets it.
 */
export type DocumentItem = {
  itemId: string;
  label: string;
  status:
    'Received' | 'Verified' | 'Sent for signature' | 'Signed' | 'Acknowledged';
  fileName: string;
  sizeBytes: number;
  mimeType: string;
  uploadedAt: string;
  verifiedAt: string | null;
  storageKey: string | null;
  /**
   * Last time loan operations asked `resendSignatureRequest()` to nudge the
   * borrower about this item - `null` until the first resend. There is no
   * real notification channel behind this (borrower notifications are WF-6,
   * not built) - it records that staff followed up, visible to other staff
   * on the case, not an automatic message to the borrower. See design.md of
   * `real-signing-status-screen`.
   */
  remindedAt: string | null;
};

@Entity({ name: 'applications' })
@Index(['tenantId', 'borrowerId', 'productCode'])
export class ApplicationEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id' })
  tenantId!: string;

  @Column({ name: 'borrower_id', type: 'uuid' })
  borrowerId!: string;

  @Column({ name: 'product_code' })
  productCode!: string;

  /** Centavos (integer minor units), per AGENTS.md's money rule. */
  @Column({ type: 'integer' })
  amount!: number;

  @Column()
  tenor!: number;

  @Column({ type: 'integer' })
  income!: number;

  @Column({ type: 'integer' })
  obligations!: number;

  @Column()
  purpose!: string;

  /**
   * Starts from the decision outcome (approve/refer -> Review or Offer,
   * decline -> Declined). Besides the simulated client's own
   * `PATCH /applications/:id/close` (its simulated bank progression
   * reaching a terminal stage), this is now also advanced for real by the
   * owning borrower via `acceptOffer()` (Offer -> Documentation) and
   * `signClosingDocuments()` (Documentation -> Booking, once every closing
   * document is signed) - see design.md of `document-signing`. `Booking`
   * also now advances for real via the maker-checker booking workflow
   * (`submitBooking()`/`checkBooking()`, BKG-2): `Booking` -> `Pending
   * checker` -> `Disbursed` (or back to `Booking` on a simulated
   * core-banking failure) - see design.md of `real-booking-and-disbursement`.
   */
  @Column({ type: 'varchar' })
  stage!: ApplicationStage;

  /** The full, immutable decision record - frozen at creation, never edited. */
  @Column({ type: 'jsonb' })
  decision!: DecisionRecord;

  /** Set when an approver decides a recommended (`Approval`-stage) application. */
  @Column({ name: 'reviewer_id', type: 'uuid', nullable: true })
  reviewerId!: string | null;

  /** Set only on a decline; one of `DECLINE_REASON_CODES`. */
  @Column({ name: 'decline_reason_code', type: 'varchar', nullable: true })
  declineReasonCode!: string | null;

  /** When an approver decided this application (approve or decline). */
  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt!: Date | null;

  /** The officer who claimed this application from the Unassigned queue. */
  @Column({ name: 'assignee_id', type: 'uuid', nullable: true })
  assigneeId!: string | null;

  @Column({ name: 'assigned_at', type: 'timestamptz', nullable: true })
  assignedAt!: Date | null;

  /**
   * When `stage` last changed - overwritten on every transition (create,
   * decide, request-info, resolve-info). Powers the computed `slaHoursLeft`
   * on reads; `pick()` never touches it since it doesn't change `stage`.
   */
  @Column({ name: 'stage_entered_at', type: 'timestamptz', nullable: true })
  stageEnteredAt!: Date | null;

  /** Set only while in `Info requested`; cleared on resolve. */
  @Column({
    name: 'info_request_items',
    type: 'text',
    array: true,
    nullable: true,
  })
  infoRequestItems!: string[] | null;

  @Column({ name: 'info_request_message', type: 'varchar', nullable: true })
  infoRequestMessage!: string | null;

  /** Set once by `recommend()`; cleared by `returnToOfficer()`; never edited. */
  @Column({ type: 'jsonb', nullable: true })
  recommendation!: Recommendation | null;

  /** Uploaded documents, keyed by `itemId` within the array. `null` until the first upload. */
  @Column({ type: 'jsonb', nullable: true })
  documents!: DocumentItem[] | null;

  /**
   * Simulated bank-statement analysis (DEC-3) - separate from `decision`,
   * which stays immutable; this is new evidence gathered afterward, not a
   * retroactive edit. `null` until a bank statement has been analyzed.
   * See design.md of `bank-statement-analysis`.
   */
  @Column({ name: 'bank_statement_analysis', type: 'jsonb', nullable: true })
  bankStatementAnalysis!: BankStatementAnalysis | null;

  /**
   * Points at the real uploaded bank-statement file
   * (`DocumentStorageService`) - `null` until one is uploaded, or for a
   * row written before this column existed. Kept separate from
   * `bankStatementAnalysis` (a `packages/core` pure-function output type)
   * rather than added to it, so that shared type stays a pure simulation
   * result with no API-layer storage concern mixed in.
   */
  @Column({
    name: 'bank_statement_storage_key',
    type: 'varchar',
    nullable: true,
  })
  bankStatementStorageKey!: string | null;

  /** `null` until the application is first submitted for booking (BKG-2). */
  @Column({ type: 'jsonb', nullable: true })
  booking!: BookingState | null;

  /**
   * The submitting branch officer's own branch, for a branch-assisted
   * application (INT-2) - `null` for every digital-channel application,
   * permanently (not a placeholder; see `real-branch-scoped-queue`'s
   * design.md). Scopes the `branch` role's own queue view.
   */
  @Column({ type: 'varchar', nullable: true })
  branch!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
