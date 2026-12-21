import { OmitType } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { UpsertLocationDto } from '../locations/dto/upsert-location.dto';
import type { BusinessHours } from '../locations/entities/location.entity';

export class SetupAddressDto extends OmitType(UpsertLocationDto, ['business_hours'] as const) {}
export class SetupLocationDto extends UpsertLocationDto {}
export class SetupProfessionalDto {
  @IsBoolean() myself: boolean;
  @IsString() @Length(1, 120) name: string;
  @IsEmail() email: string;
}
export class SetupServiceDto {
  @IsOptional() @IsBoolean() details_only?: boolean;
  @IsOptional() @IsArray() payment_prices?: unknown[];
  @IsOptional() @IsArray() payment_rates?: unknown[];
  @IsString() @Length(1, 120) name: string;
  @IsInt() @Min(5) @Max(1440) duration_minutes: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(99999999) price: number;
  @IsString() @Length(3, 3) currency: string;
  @IsOptional() @IsBoolean() requires_confirmation?: boolean;
}
export class SetupScheduleDto {
  @IsArray() business_hours: BusinessHours;
}
