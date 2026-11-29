import { IsIn, IsOptional, IsString } from 'class-validator';

import type { ConsentChannel, ConsentKind } from '../consent.entity';

const CONSENT_KINDS: ConsentKind[] = [
  'credit_check',
  'data_processing',
  'terms',
];

const CONSENT_CHANNELS: ConsentChannel[] = ['digital', 'branch'];

export class ListConsentRecordsDto {
  @IsOptional()
  @IsIn(CONSENT_KINDS)
  kind?: ConsentKind;

  @IsOptional()
  @IsIn(CONSENT_CHANNELS)
  channel?: ConsentChannel;

  @IsOptional()
  @IsString()
  search?: string;
}
