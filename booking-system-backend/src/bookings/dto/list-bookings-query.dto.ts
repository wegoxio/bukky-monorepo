import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { BOOKING_STATUSES } from '../bookings.constants';

export const BOOKING_LIST_SORTS = ['created_desc', 'start_asc'] as const;

export class ListBookingsQueryDto {
  @IsOptional()
  @IsUUID('4')
  location_id?: string;

  @IsOptional()
  @IsUUID('4')
  tenant_id?: string;

  @IsOptional()
  @IsUUID('4')
  employee_id?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date_from?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date_to?: string;

  @IsOptional()
  @IsString()
  @Length(2, 64)
  timezone?: string;

  @IsOptional()
  @IsIn(BOOKING_STATUSES)
  status?: (typeof BOOKING_STATUSES)[number];

  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsIn(BOOKING_LIST_SORTS)
  sort?: (typeof BOOKING_LIST_SORTS)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(100)
  limit?: number;
}
