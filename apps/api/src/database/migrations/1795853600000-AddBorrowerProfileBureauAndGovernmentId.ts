import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WF-4's two remaining unmet ACs: bureau/internal-relationship data shown
 * side by side, and a masked, revealable government ID. Existing
 * `borrower_profiles` rows predate these 8 fields - backfilled below to a
 * deterministic default for historical data, not a claim those borrowers
 * actually have these exact figures. Every row created after this
 * migration gets real values directly from `simulateNewBorrowerProfile()`
 * (and, for `government_id_number`, from the borrower's own id at
 * creation time) - see `real-bureau-and-identity-detail`'s design.md
 * Migration Plan, same nullable-then-backfill-then-NOT-NULL shape as
 * `AddConsentChannel`.
 */
export class AddBorrowerProfileBureauAndGovernmentId1795853600000 implements MigrationInterface {
  name = 'AddBorrowerProfileBureauAndGovernmentId1795853600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "borrower_profiles"
        ADD "bureau_score" integer,
        ADD "trade_lines" integer,
        ADD "utilisation_pct" integer,
        ADD "delinquencies" integer,
        ADD "deposit_balance" integer,
        ADD "monthly_inflows" integer,
        ADD "existing_loans" integer,
        ADD "government_id_number" character varying
    `);
    // Backfill: bureau_score/trade_lines/utilisation_pct/delinquencies/
    // existing_loans reuse the same fixed defaults simulateNewBorrowerProfile()
    // generates for a thin-file new registrant - consistency over inventing
    // a different historical default. deposit_balance/monthly_inflows are
    // backfilled to 0, per design.md's Migration Plan: an honest placeholder
    // for pre-existing rows (we have no real historical figure for them),
    // not a positive, fabricated claim that every pre-existing borrower
    // happens to have the same deposit/inflow figures a brand-new
    // registrant gets.
    await queryRunner.query(`
      UPDATE "borrower_profiles" SET
        "bureau_score" = 650,
        "trade_lines" = 1,
        "utilisation_pct" = 0,
        "delinquencies" = 0,
        "deposit_balance" = 0,
        "monthly_inflows" = 0,
        "existing_loans" = 0
      WHERE "bureau_score" IS NULL
    `);
    // government_id_number is derived from the borrower's own id (same
    // SIM-style simulated-deterministic pattern as LoanAccountEntity.disbTo)
    // - computed per-row since it must be unique per borrower, not a
    // single constant UPDATE like the other 7 columns.
    await queryRunner.query(`
      UPDATE "borrower_profiles" SET
        "government_id_number" =
          lpad((('x' || substr(md5("user_id"::text), 1, 8))::bit(32)::bigint % 1000000000000)::text, 12, '0')
      WHERE "government_id_number" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "borrower_profiles"
        ALTER COLUMN "bureau_score" SET NOT NULL,
        ALTER COLUMN "trade_lines" SET NOT NULL,
        ALTER COLUMN "utilisation_pct" SET NOT NULL,
        ALTER COLUMN "delinquencies" SET NOT NULL,
        ALTER COLUMN "deposit_balance" SET NOT NULL,
        ALTER COLUMN "monthly_inflows" SET NOT NULL,
        ALTER COLUMN "existing_loans" SET NOT NULL,
        ALTER COLUMN "government_id_number" SET NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "borrower_profiles"
        DROP COLUMN "bureau_score",
        DROP COLUMN "trade_lines",
        DROP COLUMN "utilisation_pct",
        DROP COLUMN "delinquencies",
        DROP COLUMN "deposit_balance",
        DROP COLUMN "monthly_inflows",
        DROP COLUMN "existing_loans",
        DROP COLUMN "government_id_number"
    `);
  }
}
