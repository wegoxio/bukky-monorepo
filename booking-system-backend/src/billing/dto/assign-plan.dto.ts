import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AssignPlanDto {
  @IsUUID() plan_id: string;
  @IsOptional() @IsIn(['MONTH', 'YEAR']) interval?: 'MONTH' | 'YEAR';
  @IsOptional() @IsDateString() starts_at?: string;
  @IsString() @MinLength(3) @MaxLength(500) reason: string;
  @IsOptional() @IsIn(['IMMEDIATE', 'END_OF_PERIOD']) effective?: 'IMMEDIATE' | 'END_OF_PERIOD';
}
