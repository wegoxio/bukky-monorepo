import { IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { Transform } from 'class-transformer';

export class ChangeOperatingModelDto {
  @IsIn(['TEAM', 'SOLO_PROVIDER']) operating_model: 'TEAM' | 'SOLO_PROVIDER';
  @IsOptional() @IsUUID() primary_owner_user_id?: string;
  @IsOptional() @IsUUID() employee_id?: string;
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 500)
  reason: string;
}
