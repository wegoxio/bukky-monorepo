import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { PaymentMethod } from '../entities/payment.entity';

export class RecordManualPaymentDto {
  @IsUUID() invoice_id: string;
  @IsString() @MaxLength(120) reference: string;
  @IsInt() @Min(1) @Max(999_999_999) amount_minor: number;
  @IsIn(['BANK_TRANSFER', 'CASH', 'CARD_EXTERNAL', 'ZELLE', 'MOBILE_PAYMENT', 'OTHER'])
  method: PaymentMethod;
  @IsOptional() @IsDateString() paid_at?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
