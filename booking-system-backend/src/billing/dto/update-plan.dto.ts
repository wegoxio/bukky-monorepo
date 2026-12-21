import { IsBoolean, IsInt, IsObject, IsOptional, IsString, Length, Min } from 'class-validator';
import type { PlanFeatures, PlanLimits } from '../entities/plan.entity';

export class UpdatePlanDto {
  @IsOptional() @IsString() @Length(1, 100) name?: string;
  @IsOptional() @IsString() @Length(0, 255) description?: string;
  @IsOptional() @IsBoolean() is_active?: boolean;
  @IsOptional() @IsBoolean() is_public?: boolean;
  @IsOptional() @IsInt() @Min(0) trial_days?: number;
  @IsOptional() @IsInt() @Min(0) sort_order?: number;
  @IsOptional() @IsObject() limits?: PlanLimits;
  @IsOptional() @IsObject() features?: PlanFeatures;
  @IsOptional() @IsInt() @Min(0) monthly_amount_minor?: number;
  @IsOptional() @IsInt() @Min(0) yearly_amount_minor?: number;
}
