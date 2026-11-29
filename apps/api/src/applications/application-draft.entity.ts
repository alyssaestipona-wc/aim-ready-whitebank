import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * A borrower's own incomplete application for a product, saved before any
 * real `ApplicationEntity` exists - exactly the partial, not-yet-valid
 * state `submitApplication()`'s own strict validation has nowhere to hold.
 * One row per (tenantId, borrowerId, productCode): saving again overwrites
 * in place, never stacks. See `real-application-draft-resume`'s design.md
 * for why this is a separate entity rather than a `'Draft'`
 * `ApplicationStage`.
 */
@Entity({ name: 'application_drafts' })
export class ApplicationDraftEntity {
  @PrimaryColumn({ name: 'tenant_id' })
  tenantId!: string;

  @PrimaryColumn({ name: 'borrower_id', type: 'uuid' })
  borrowerId!: string;

  @PrimaryColumn({ name: 'product_code' })
  productCode!: string;

  @Column({ type: 'integer', nullable: true })
  amount!: number | null;

  @Column({ type: 'integer', nullable: true })
  tenor!: number | null;

  @Column({ type: 'integer', nullable: true })
  income!: number | null;

  @Column({ type: 'integer', nullable: true })
  obligations!: number | null;

  @Column({ type: 'varchar', nullable: true })
  purpose!: string | null;

  @Column({ name: 'consent_credit', type: 'boolean', nullable: true })
  consentCredit!: boolean | null;

  @Column({ name: 'consent_data', type: 'boolean', nullable: true })
  consentData!: boolean | null;

  @Column({ name: 'consent_terms', type: 'boolean', nullable: true })
  consentTerms!: boolean | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  /**
   * Expiry (30 days, configurable) is measured from this column, not
   * `createdAt` - an actively-edited draft's clock resets on every
   * autosave, so it never expires out from under a borrower still filling
   * it in. Computed on read, never swept by a job - see `isDraftExpired()`.
   */
  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
