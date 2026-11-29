import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A branch officer provisions a borrower identity before that borrower has
 * ever chosen a password (no counter-side password entry - see
 * `ApplicationsService.createBranchAssisted()`). A null `password_hash`
 * represents that real "no password set yet" state - `AuthService.login()`
 * refuses any login attempt for a null-password account, never silently
 * accepting a guessable placeholder.
 */
export class MakeUserPasswordHashNullable1795852900000 implements MigrationInterface {
  name = 'MakeUserPasswordHashNullable1795852900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "password_hash" SET NOT NULL`,
    );
  }
}
