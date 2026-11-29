import { IsBoolean } from 'class-validator';

export class AcceptOfferDto {
  @IsBoolean()
  acknowledged!: boolean;
}
