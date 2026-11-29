import { IsIn, IsInt, IsPositive } from 'class-validator';

import type { ProductCode } from '../policy';

export class EstimateDto {
  @IsIn(['PL', 'SL'])
  product!: ProductCode;

  @IsInt()
  @IsPositive()
  amount!: number;

  @IsInt()
  @IsPositive()
  tenor!: number;
}
