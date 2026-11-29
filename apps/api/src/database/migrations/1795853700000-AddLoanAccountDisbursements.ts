import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * BKG-5's disbursement-destination-config primitive: `disb_to` (a single
 * string) is replaced by `disbursements` (a jsonb array of one or two
 * resolved destination records), since a split disbursement needs more
 * than one. Every existing row was created before any `third_party` or
 * `split` product config existed, so each one's prior `disb_to` value was
 * always a `borrower_account`-only, full-principal disbursement - the
 * backfill below is a faithful, lossless restatement of that fact, not a
 * fabricated default. See `real-disbursement-destination-config`'s
 * design.md Migration Plan, same nullable-then-backfill-then-NOT-NULL
 * shape as `AddBorrowerProfileBureauAndGovernmentId`.
 */
export class AddLoanAccountDisbursements1795853700000 implements MigrationInterface {
  name = 'AddLoanAccountDisbursements1795853700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "loan_account" ADD "disbursements" jsonb
    `);
    await queryRunner.query(`
      UPDATE "loan_account" SET "disbursements" = jsonb_build_array(
        jsonb_build_object(
          'type', 'borrower_account',
          'ref', "disb_to",
          'label', "disb_to",
          'amount', "principal"
        )
      )
      WHERE "disbursements" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "loan_account"
        ALTER COLUMN "disbursements" SET NOT NULL,
        DROP COLUMN "disb_to"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "loan_account" ADD "disb_to" character varying
    `);
    await queryRunner.query(`
      UPDATE "loan_account" SET "disb_to" = "disbursements"->0->>'ref'
    `);
    await queryRunner.query(`
      ALTER TABLE "loan_account"
        ALTER COLUMN "disb_to" SET NOT NULL,
        DROP COLUMN "disbursements"
    `);
  }
}
