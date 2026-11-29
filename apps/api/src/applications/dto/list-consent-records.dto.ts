import { IsIn, IsOptional, IsString } from 'class-validator';

import type { ConsentKind } from '../consent.entity';

const CONSENT_KINDS: ConsentKind[] = [
  'credit_check',
  'data_processing',
  'terms',
];

export class ListConsentRecordsDto {
  @IsOptional()
  @IsIn(CONSENT_KINDS)
  kind?: ConsentKind;

  @IsOptional()
  @IsString()
  search?: string;
}
