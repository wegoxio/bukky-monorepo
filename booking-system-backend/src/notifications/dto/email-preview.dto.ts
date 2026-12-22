import { IsEnum, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export const EMAIL_PREVIEW_TEMPLATES = ['BOOKING', 'ACCOUNT_ACCESS'] as const;
export const EMAIL_PREVIEW_BOOKING_EVENTS = [
  'BOOKING_CREATED',
  'BOOKING_CONFIRMED',
  'BOOKING_RESCHEDULED',
  'BOOKING_COMPLETED',
  'BOOKING_CANCELLED',
  'BOOKING_REMINDER_DAY_BEFORE',
] as const;
export const EMAIL_PREVIEW_AUDIENCES = ['CUSTOMER', 'TENANT_ADMIN', 'EMPLOYEE'] as const;

export type EmailPreviewTemplate = (typeof EMAIL_PREVIEW_TEMPLATES)[number];
export type EmailPreviewBookingEvent = (typeof EMAIL_PREVIEW_BOOKING_EVENTS)[number];
export type EmailPreviewAudience = (typeof EMAIL_PREVIEW_AUDIENCES)[number];

const HEX_COLOR_PATTERN = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export class EmailPreviewQueryDto {
  @IsOptional()
  @IsEnum(EMAIL_PREVIEW_TEMPLATES)
  template?: EmailPreviewTemplate;

  @IsOptional()
  @IsEnum(EMAIL_PREVIEW_BOOKING_EVENTS)
  event?: EmailPreviewBookingEvent;

  @IsOptional()
  @IsEnum(EMAIL_PREVIEW_AUDIENCES)
  audience?: EmailPreviewAudience;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_PATTERN, { message: 'primary debe ser un color hexadecimal.' })
  primary?: string;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_PATTERN, { message: 'secondary debe ser un color hexadecimal.' })
  secondary?: string;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_PATTERN, { message: 'tertiary debe ser un color hexadecimal.' })
  tertiary?: string;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_PATTERN, { message: 'textPrimary debe ser un color hexadecimal.' })
  textPrimary?: string;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_PATTERN, { message: 'textSecondary debe ser un color hexadecimal.' })
  textSecondary?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  appName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  logoUrl?: string;
}
