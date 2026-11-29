import { IsIn, IsOptional } from 'class-validator';

import type { ApplicationStage } from '../application.entity';
import { PRODUCTS, type ProductCode } from '../policy';

const STAGES: ApplicationStage[] = [
  'Review',
  'Info requested',
  'Approval',
  'Offer',
  'Declined',
  'Disbursed',
  'Withdrawn',
];

const PRODUCT_CODES = Object.keys(PRODUCTS) as ProductCode[];

export type QueueFilter = 'mine' | 'team' | 'unassigned';
const QUEUE_FILTERS: QueueFilter[] = ['mine', 'team', 'unassigned'];

/** Shared stage pool a "team queue" draws from - cases any team member could pick up or is working. */
export const TEAM_QUEUE_STAGES: ApplicationStage[] = [
  'Review',
  'Info requested',
];

export class ListApplicationsDto {
  @IsOptional()
  @IsIn(STAGES)
  stage?: ApplicationStage;

  @IsOptional()
  @IsIn(PRODUCT_CODES)
  product?: ProductCode;

  @IsOptional()
  @IsIn(QUEUE_FILTERS)
  queue?: QueueFilter;
}
