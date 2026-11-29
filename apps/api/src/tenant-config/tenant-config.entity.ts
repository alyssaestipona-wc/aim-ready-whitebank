import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * One row per tenant (Phase 1 has exactly one, seeded directly by its own
 * migration). The live source of `killSwitch`/`bureauDown`/the approver's
 * delegated-authority profile, replacing the static constants `policy.ts`
 * used to carry (`POLICY.killSwitch`/`bureauDown`, then `APPROVER_AUTHORITY`).
 */
@Entity({ name: 'tenant_config' })
export class TenantConfigEntity {
  @PrimaryColumn({ name: 'tenant_id' })
  tenantId!: string;

  @Column({ name: 'kill_switch', default: false })
  killSwitch!: boolean;

  @Column({ name: 'bureau_down', default: false })
  bureauDown!: boolean;

  /** Simulated core-banking outage, same role for booking as `bureauDown` plays for decisioning. See `real-booking-and-disbursement`. */
  @Column({ name: 'core_banking_down', default: false })
  coreBankingDown!: boolean;

  /** Integer centavos. The approver's delegated amount limit - see `configurable-approval-matrix`. */
  @Column({ name: 'approver_amount_limit', type: 'integer' })
  approverAmountLimit!: number;

  /** The approver's delegated grade range, e.g. `['A','B','C']`. */
  @Column({ name: 'approver_grades', type: 'text', array: true })
  approverGrades!: string[];

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
