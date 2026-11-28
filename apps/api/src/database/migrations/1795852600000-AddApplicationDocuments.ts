import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddApplicationDocuments1795852600000 implements MigrationInterface {
  name = 'AddApplicationDocuments1795852600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn(
      'applications',
      new TableColumn({
        name: 'documents',
        type: 'jsonb',
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('applications', 'documents');
  }
}
