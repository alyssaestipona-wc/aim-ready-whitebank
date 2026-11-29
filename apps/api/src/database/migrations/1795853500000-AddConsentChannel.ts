import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * INT-4's one remaining unmet AC: each consent record stores the channel
 * it was captured on. Existing rows predate this field - both `create()`
 * and `createBranchAssisted()` were already real before this migration,
 * but neither recorded which channel was which. Backfilling every
 * existing row to `'digital'` is a best-effort default for historical
 * data, not a claim that every one of them was in fact digital - see
 * `real-consent-channel`'s design.md Migration Plan.
 */
export class AddConsentChannel1795853500000 implements MigrationInterface {
  name = 'AddConsentChannel1795853500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "consents" ADD "channel" character varying`,
    );
    await queryRunner.query(
      `UPDATE "consents" SET "channel" = 'digital' WHERE "channel" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "consents" ALTER COLUMN "channel" SET NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "consents" DROP COLUMN "channel"`);
  }
}
