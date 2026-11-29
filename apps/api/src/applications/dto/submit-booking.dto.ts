import { IsString, MinLength } from 'class-validator';

export class SubmitBookingDto {
  @IsString()
  @MinLength(1)
  idempotencyKey!: string;
}
