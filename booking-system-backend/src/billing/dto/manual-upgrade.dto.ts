import { Type } from 'class-transformer';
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
  ValidateNested,
} from 'class-validator';
import type { PaymentMethod } from '../entities/payment.entity';

export class ManualUpgradePaymentDto {
  @IsString() @MaxLength(120) reference: string;
  @IsInt() @Min(1) @Max(999_999_999) amount_minor: number;
  @IsIn(['BANK_TRANSFER', 'CASH', 'CARD_EXTERNAL', 'ZELLE', 'MOBILE_PAYMENT', 'OTHER'])
  method: PaymentMethod;
  @IsOptional() @IsDateString() paid_at?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class ManualUpgradeDto {
  @IsUUID() plan_price_id: string;
  @IsIn(['MONTH', 'YEAR']) interval: 'MONTH' | 'YEAR';
  @IsOptional() @IsString() @MaxLength(40) coupon_code?: string;
  @ValidateNested() @Type(() => ManualUpgradePaymentDto) payment: ManualUpgradePaymentDto;
}
