import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `analyzeBankStatement()` now stores the real uploaded bank-statement
 * file (see `real-document-generation-and-storage`'s design.md), pointed
 * at by this new column. Nullable, no backfill: an existing application's
 * `bank_statement_storage_key` being `NULL` genuinely means no file was
 * ever stored for it (uploads before this migration only kept metadata) -
 * not a placeholder standing in for a real historical value, so there is
 * nothing to backfill it to.
 */
export class AddBankStatementStorageKey1795853800000 implements MigrationInterface {
  name = 'AddBankStatementStorageKey1795853800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" ADD "bank_statement_storage_key" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" DROP COLUMN "bank_statement_storage_key"`,
    );
  }
}
