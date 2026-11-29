import 'reflect-metadata';

import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { TenantConfigController } from './tenant-config.controller';

const proto = TenantConfigController.prototype as unknown as Record<
  string,
  object
>;

function rolesOf(target: object): unknown {
  return Reflect.getMetadata(ROLES_KEY, target);
}

describe('TenantConfigController roles', () => {
  it('restricts the whole controller to the admin role', () => {
    expect(rolesOf(TenantConfigController)).toEqual(['admin']);
  });

  it('overrides getApprovalAuthority to approver/risk/compliance, not admin', () => {
    expect(rolesOf(proto.getApprovalAuthority)).toEqual([
      'approver',
      'risk',
      'compliance',
    ]);
  });

  it('overrides getDecisioningStatus to officer/approver/risk/compliance, not admin', () => {
    expect(rolesOf(proto.getDecisioningStatus)).toEqual([
      'officer',
      'approver',
      'risk',
      'compliance',
    ]);
  });
});
