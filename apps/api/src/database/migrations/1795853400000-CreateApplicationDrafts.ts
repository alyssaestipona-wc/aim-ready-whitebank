import { MigrationInterface, QueryRunner, Table } from 'typeorm';

export class CreateApplicationDrafts1795853400000 implements MigrationInterface {
  name = 'CreateApplicationDrafts1795853400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'application_drafts',
        columns: [
          { name: 'tenant_id', type: 'varchar', isPrimary: true },
          { name: 'borrower_id', type: 'uuid', isPrimary: true },
          { name: 'product_code', type: 'varchar', isPrimary: true },
          { name: 'amount', type: 'integer', isNullable: true },
          { name: 'tenor', type: 'integer', isNullable: true },
          { name: 'income', type: 'integer', isNullable: true },
          { name: 'obligations', type: 'integer', isNullable: true },
          { name: 'purpose', type: 'varchar', isNullable: true },
          { name: 'consent_credit', type: 'boolean', isNullable: true },
          { name: 'consent_data', type: 'boolean', isNullable: true },
          { name: 'consent_terms', type: 'boolean', isNullable: true },
          { name: 'created_at', type: 'timestamptz', default: 'now()' },
          { name: 'updated_at', type: 'timestamptz', default: 'now()' },
        ],
      }),
      true,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('application_drafts');
  }
}
