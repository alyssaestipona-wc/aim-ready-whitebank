import { IsString, MinLength } from 'class-validator';

/** `fileName`/`sizeBytes`/`mimeType` now come from the real uploaded `Express.Multer.File`, never a client-asserted body field. */
export class UploadDocumentDto {
  @IsString()
  @MinLength(1)
  itemId!: string;
}
