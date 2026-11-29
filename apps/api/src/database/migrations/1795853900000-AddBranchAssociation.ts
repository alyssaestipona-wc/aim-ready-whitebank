import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WF-1's real gap for the `branch` role: nothing anywhere recorded which
 * physical branch a staff account or an application belonged to, so a
 * branch officer's "My queue"/"Team"/"Unassigned" view could never be
 * scoped to their own branch - see `real-branch-scoped-queue`'s design.md.
 *
 * Both columns stay permanently nullable, unlike `AddConsentChannel`'s
 * NOT NULL conversion - `NULL` is a legitimate, permanent state here
 * (every digital-channel application and every non-branch staff account
 * has no branch, by design, not as a placeholder awaiting backfill), not
 * a value every row is expected to eventually have.
 *
 * The one seeded `branch`-role account (`branchofficer@kalinawbank.ph`)
 * is backfilled to `'Makati Ayala'`, lifted from its own existing display
 * text (`apps/backoffice/src/mock/constants.ts`'s `unit: "Makati Ayala
 * branch"`) - the same "lift the real value from what already describes
 * it" rule this codebase's seed data already follows. No existing
 * `applications` row is backfilled: unlike consent's channel, there is no
 * single honest default for a historical application's branch (it was
 * never tracked, and defaulting it to `NULL` already means exactly what
 * it already means - "not tied to a branch" - so backfilling it to
 * anything else would be a fabricated claim, not a best-effort default).
 */
export class AddBranchAssociation1795853900000 implements MigrationInterface {
  name = 'AddBranchAssociation1795853900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "branch" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD "branch" character varying`,
    );
    await queryRunner.query(
      `UPDATE "users" SET "branch" = 'Makati Ayala' WHERE "email" = 'branchofficer@kalinawbank.ph'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "applications" DROP COLUMN "branch"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "branch"`);
  }
}
