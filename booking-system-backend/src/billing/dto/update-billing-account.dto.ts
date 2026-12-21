import { IsEmail, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateBillingAccountDto {
  @IsOptional() @IsEmail() @MaxLength(255) billing_email?: string;
  @IsOptional() @IsString() @MaxLength(180) legal_name?: string;
  @IsOptional() @IsString() @MaxLength(80) tax_id?: string;
  @IsOptional() @IsString() @MaxLength(2) country_code?: string;
  @IsOptional() @IsIn(['USD']) currency?: string;
  @IsOptional() @IsString() @MaxLength(64) timezone?: string;
}
