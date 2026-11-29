import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import { CreateApplicationDto } from './create-application.dto';

/**
 * A branch officer capturing a walk-in, new-to-bank customer (INT-2). Same
 * application-side fields as `CreateApplicationDto`, plus the minimum
 * customer-identity fields needed to provision a real borrower record - see
 * `ApplicationsService.createBranchAssisted()`.
 */
export class CreateBranchApplicationDto extends CreateApplicationDto {
  @IsEmail()
  customerEmail!: string;

  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  customerName!: string;

  @IsInt()
  @Min(18)
  @Max(100)
  customerAge!: number;
}
