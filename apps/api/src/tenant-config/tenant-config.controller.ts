import { Body, Controller, Get, Patch, Req } from '@nestjs/common';

import type { RequestWithSession } from '../auth/guards/session-role.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  TenantConfigService,
  type TenantConfig,
} from './tenant-config.service';
import { UpdateTenantConfigDto } from './dto/update-tenant-config.dto';

export type ApprovalAuthority = {
  approverAmountLimit: number;
  approverGrades: string[];
};

export type DecisioningStatus = {
  killSwitch: boolean;
  bureauDown: boolean;
};

@Controller('tenant-config')
@Roles('admin')
export class TenantConfigController {
  constructor(private readonly tenantConfig: TenantConfigService) {}

  @Get()
  get(@Req() req: RequestWithSession): Promise<TenantConfig> {
    const user = req.user!;
    return this.tenantConfig.get(user.tenantId);
  }

  /**
   * Narrower than `GET /tenant-config` (no `killSwitch`/`bureauDown`) -
   * staff who work approvals need to see the delegated-authority limit,
   * not the whole admin-only tenant-config surface. See WF-8 of
   * `configurable-approval-matrix`.
   */
  @Get('approval-authority')
  @Roles('approver', 'risk', 'compliance')
  async getApprovalAuthority(
    @Req() req: RequestWithSession,
  ): Promise<ApprovalAuthority> {
    const user = req.user!;
    const cfg = await this.tenantConfig.get(user.tenantId);
    return {
      approverAmountLimit: cfg.approverAmountLimit,
      approverGrades: cfg.approverGrades,
    };
  }

  /**
   * Narrower than `GET /tenant-config` (no delegated-authority fields) -
   * the Decisioning dashboard (DEC-7) needs to show whether the kill
   * switch or a bureau outage is forcing every new application to manual
   * review, not the whole admin-only tenant-config surface. Same pattern
   * as `getApprovalAuthority` above.
   */
  @Get('decisioning-status')
  @Roles('officer', 'approver', 'risk', 'compliance')
  async getDecisioningStatus(
    @Req() req: RequestWithSession,
  ): Promise<DecisioningStatus> {
    const user = req.user!;
    const cfg = await this.tenantConfig.get(user.tenantId);
    return { killSwitch: cfg.killSwitch, bureauDown: cfg.bureauDown };
  }

  @Patch()
  update(
    @Req() req: RequestWithSession,
    @Body() dto: UpdateTenantConfigDto,
  ): Promise<TenantConfig> {
    const user = req.user!;
    return this.tenantConfig.set(user.tenantId, dto);
  }
}
