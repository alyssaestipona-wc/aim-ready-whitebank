import { MigrationInterface, QueryRunner, TableIndex } from 'typeorm';

export class WidenOpenApplicationIndexForDocumentation1795853100000 implements MigrationInterface {
  name = 'WidenOpenApplicationIndexForDocumentation1795853100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 'Documentation'/'Booking' are now open stages too (DOC-4) - an
    // application mid-closing still has an open application for the
    // duplicate-check's purposes. Postgres can't ALTER an index predicate
    // in place, so the index is dropped and recreated with the wider
    // predicate, same as `AddRecommendationAndTenantConfig` did for
    // 'Approval'.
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
        where: "stage IN ('Review', 'Info requested', 'Approval', 'Offer')",
      }),
    );
  }
}
