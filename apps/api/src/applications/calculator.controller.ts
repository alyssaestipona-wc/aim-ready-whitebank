import { Body, Controller, HttpCode, Post } from '@nestjs/common';

import { Public } from '../auth/decorators/public.decorator';
import {
  ApplicationsService,
  type EstimateResult,
} from './applications.service';
import { EstimateDto } from './dto/estimate.dto';

/**
 * Its own controller, not a route on `ApplicationsController`: that
 * controller carries a class-level `@Roles('borrower')`, and this
 * endpoint must work with no session at all (INT-1's "before I start the
 * formal application"). `@Public()` short-circuits `SessionRoleGuard`
 * before any token/role check.
 */
@Controller('calculator')
@Public()
export class CalculatorController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post('estimate')
  @HttpCode(200)
  estimate(@Body() dto: EstimateDto): EstimateResult {
    return this.applications.estimate(dto);
  }
}
