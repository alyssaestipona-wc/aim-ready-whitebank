import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
  TableIndex,
} from 'typeorm';

export class CreateLoanAccountAndCoreBankingDown1795853200000 implements MigrationInterface {
  name = 'CreateLoanAccountAndCoreBankingDown1795853200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'loan_account',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            default: 'gen_random_uuid()',
          },
          { name: 'tenant_id', type: 'varchar' },
          { name: 'application_id', type: 'uuid' },
          { name: 'loan_no', type: 'varchar' },
          { name: 'principal', type: 'integer' },
          { name: 'tenor', type: 'integer' },
          { name: 'grade', type: 'varchar' },
          { name: 'monthly_payment', type: 'integer' },
          { name: 'disb_to', type: 'varchar' },
          { name: 'status', type: 'varchar' },
          { name: 'disbursed_at', type: 'timestamptz' },
          { name: 'created_at', type: 'timestamptz', default: 'now()' },
        ],
      }),
      true,
    );
    // Enforces BKG-3's idempotency at the DB level too, not only in
    // application-level `findOne` + create logic.
    await queryRunner.createIndex(
      'loan_account',
      new TableIndex({
        name: 'idx_loan_account_tenant_application',
        columnNames: ['tenant_id', 'application_id'],
        isUnique: true,
      }),
    );

    await queryRunner.addColumn(
      'tenant_config',
      new TableColumn({
        name: 'core_banking_down',
        type: 'boolean',
        default: false,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('tenant_config', 'core_banking_down');
    await queryRunner.dropIndex(
      'loan_account',
      'idx_loan_account_tenant_application',
    );
    await queryRunner.dropTable('loan_account');
  }
}
