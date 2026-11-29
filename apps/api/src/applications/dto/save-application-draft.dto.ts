import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';

/**
 * Mirrors every `CreateApplicationDto` field, each optional - a draft is
 * explicitly pre-validation. `product` is a path param (`:product`), not a
 * body field. `submitApplication()`'s own strict checks are unchanged and
 * still the only gate a real application passes through.
 */
export class SaveApplicationDraftDto {
  @IsOptional()
  @IsInt()
  amount?: number;

  @IsOptional()
  @IsInt()
  tenor?: number;

  @IsOptional()
  @IsInt()
  income?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  obligations?: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  purpose?: string;

  @IsOptional()
  @IsBoolean()
  consentCredit?: boolean;

  @IsOptional()
  @IsBoolean()
  consentData?: boolean;

  @IsOptional()
  @IsBoolean()
  consentTerms?: boolean;
}
