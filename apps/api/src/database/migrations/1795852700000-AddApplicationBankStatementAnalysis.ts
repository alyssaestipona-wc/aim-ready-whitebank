import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddApplicationBankStatementAnalysis1795852700000 implements MigrationInterface {
  name = 'AddApplicationBankStatementAnalysis1795852700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn(
      'applications',
      new TableColumn({
        name: 'bank_statement_analysis',
        type: 'jsonb',
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('applications', 'bank_statement_analysis');
  }
}
