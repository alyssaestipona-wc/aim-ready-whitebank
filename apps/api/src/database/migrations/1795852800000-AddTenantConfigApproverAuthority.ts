import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddTenantConfigApproverAuthority1795852800000 implements MigrationInterface {
  name = 'AddTenantConfigApproverAuthority1795852800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Defaults match `policy.ts`'s old `APPROVER_AUTHORITY` constant exactly
    // (₱1,000,000 in centavos, grades A-C), so real behavior is unchanged
    // the moment this deploys - see design.md of `configurable-approval-matrix`.
    await queryRunner.addColumn(
      'tenant_config',
      new TableColumn({
        name: 'approver_amount_limit',
        type: 'integer',
        default: 100_000_000,
      }),
    );
    await queryRunner.addColumn(
      'tenant_config',
      new TableColumn({
        name: 'approver_grades',
        type: 'text',
        isArray: true,
        default: `'{A,B,C}'`,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('tenant_config', 'approver_grades');
    await queryRunner.dropColumn('tenant_config', 'approver_amount_limit');
  }
}
