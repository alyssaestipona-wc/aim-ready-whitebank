import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Min,
} from 'class-validator';

const GRADES = ['A', 'B', 'C', 'D', 'E'] as const;

export class UpdateTenantConfigDto {
  @IsOptional()
  @IsBoolean()
  killSwitch?: boolean;

  @IsOptional()
  @IsBoolean()
  bureauDown?: boolean;

  @IsOptional()
  @IsBoolean()
  coreBankingDown?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  approverAmountLimit?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(GRADES, { each: true })
  approverGrades?: string[];
}
