import {
  MigrationInterface,
  QueryRunner,
  TableColumn,
  TableIndex,
} from 'typeorm';

export class AddApplicationBookingAndPendingCheckerStage1795853300000 implements MigrationInterface {
  name = 'AddApplicationBookingAndPendingCheckerStage1795853300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Idempotency key, submitting user id, and the last simulated
    // core-banking failure reason (if any) - a single jsonb column, same
    // convention as `recommendation`/`documents`/`bank_statement_analysis`.
    // `null` until the application is first submitted for booking.
    await queryRunner.addColumn(
      'applications',
      new TableColumn({
        name: 'booking',
        type: 'jsonb',
        isNullable: true,
      }),
    );

    // 'Pending checker' is a new open stage (BKG-2) - widen the duplicate-
    // open-application index the same way `WidenOpenApplicationIndexForDocumentation`
    // did for 'Documentation'/'Booking'. Postgres can't ALTER an index
    // predicate in place, so drop and recreate with the wider predicate.
    await queryRunner.dropIndex(
      'applications',
      'idx_applications_open_per_product',
    );
    await queryRunner.createIndex(
      'applications',
      new TableIndex({
        name: 'idx_applications_open_per_product',
        columnNames: ['tenant_id', 'borrower_id', 'product_code'],
        isUnique: true,
        where:
          "stage IN ('Review', 'Info requested', 'Approval', 'Offer', 'Documentation', 'Booking', 'Pending checker')",
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropIndex(
      'applications',
      'idx_applications_open_per_product',
    );
    await queryRunner.createIndex(
      'applications',
      new TableIndex({
        name: 'idx_applications_open_per_product',
        columnNames: ['tenant_id', 'borrower_id', 'product_code'],
        isUnique: true,
        where:
          "stage IN ('Review', 'Info requested', 'Approval', 'Offer', 'Documentation', 'Booking')",
      }),
    );
    await queryRunner.dropColumn('applications', 'booking');
  }
}
