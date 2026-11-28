import { IsInt, IsString, Min, MinLength } from 'class-validator';

export class AnalyzeBankStatementDto {
  @IsString()
  @MinLength(1)
  fileName!: string;

  @IsInt()
  @Min(1)
  sizeBytes!: number;

  @IsString()
  @MinLength(1)
  mimeType!: string;
}
