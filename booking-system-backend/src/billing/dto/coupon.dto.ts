import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { CouponDiscountType } from '../entities/coupon.entity';

export class CreateCouponDto {
  @IsString() @MaxLength(40) code: string;
  @IsString() @MaxLength(120) name: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsIn(['PERCENT', 'FIXED']) discount_type: CouponDiscountType;
  @IsInt() @Min(1) @Max(100_000_000) discount_value: number;
  @IsOptional() @IsDateString() valid_from?: string;
  @IsOptional() @IsDateString() valid_until?: string;
  @IsOptional() @IsInt() @Min(1) max_redemptions?: number;
}

export class UpdateCouponDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsBoolean() is_active?: boolean;
  @IsOptional() @IsDateString() valid_from?: string | null;
  @IsOptional() @IsDateString() valid_until?: string | null;
  @IsOptional() @IsInt() @Min(1) max_redemptions?: number | null;
}
