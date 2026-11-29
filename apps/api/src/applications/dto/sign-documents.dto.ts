import { IsBoolean, IsString, MinLength } from 'class-validator';

export class SignDocumentsDto {
  @IsString()
  @MinLength(1)
  typedName!: string;

  @IsBoolean()
  agree!: boolean;
}
