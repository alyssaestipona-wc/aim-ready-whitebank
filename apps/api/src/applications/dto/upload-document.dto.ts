import { IsInt, IsString, Min, MinLength } from 'class-validator';

export class UploadDocumentDto {
  @IsString()
  @MinLength(1)
  itemId!: string;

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
