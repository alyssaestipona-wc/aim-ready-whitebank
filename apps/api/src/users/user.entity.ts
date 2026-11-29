import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import type { AppScope, Role } from '@aim-ready/contracts';

/**
 * A seeded account for one of the three frontend apps' identities. One row
 * per email per tenant - the seeded tenant-administrator email exists only
 * with app_scope "admin", never duplicated as a "staff" row, so a staff
 * login attempt for that email resolves to a scope mismatch rather than a
 * second account.
 */
@Entity({ name: 'users' })
@Index(['tenantId', 'email'], { unique: true })
export class UserEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id' })
  tenantId!: string;

  @Column()
  email!: string;

  /**
   * Null only for a borrower provisioned by a branch officer who hasn't yet
   * set a password of their own (see `ApplicationsService.createBranchAssisted()`) -
   * never a guessable placeholder. `AuthService.login()` refuses any login
   * attempt while this is null.
   */
  @Column({ name: 'password_hash', type: 'varchar', nullable: true })
  passwordHash!: string | null;

  @Column({ name: 'app_scope', type: 'varchar' })
  appScope!: AppScope;

  @Column({ type: 'varchar' })
  role!: Role;

  @Column()
  name!: string;

  /**
   * The physical branch a `branch`-role staff account belongs to - `null`
   * for every other role (see `real-branch-scoped-queue`'s design.md).
   * Scopes that role's own queue view to their own branch's applications.
   */
  @Column({ type: 'varchar', nullable: true })
  branch!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
