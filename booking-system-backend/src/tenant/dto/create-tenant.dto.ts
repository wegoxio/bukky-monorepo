import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';

export class CreateTenantDto {
  @IsOptional() @IsIn(['TEAM', 'SOLO_PROVIDER']) operating_model?: 'TEAM' | 'SOLO_PROVIDER';
  @ValidateIf((o) => (o as CreateTenantDto).operating_model === 'SOLO_PROVIDER')
  @IsString()
  @Length(1, 120)
  owner_name?: string;
  @ValidateIf((o) => (o as CreateTenantDto).operating_model === 'SOLO_PROVIDER')
  @IsEmail()
  @Length(3, 255)
  owner_email?: string;
  @IsString()
  @IsNotEmpty()
  @Length(1, 120)
  name: string;

  @IsString()
  @IsNotEmpty()
  @Length(3, 60)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'Slug inválido. Usa minúsculas, números y guiones (sin espacios).',
  })
  slug: string;

  @IsOptional()
  @IsBoolean()
  start_with_trial?: boolean;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  initial_plan_id?: string | null;

  @IsOptional()
  @IsIn(['MONTH', 'YEAR'])
  initial_plan_interval?: 'MONTH' | 'YEAR';

  @IsOptional()
  @IsString()
  @Length(3, 500)
  initial_plan_reason?: string;
}
