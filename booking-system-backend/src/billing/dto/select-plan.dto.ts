import { IsIn, IsUUID } from 'class-validator';

export class SelectPlanDto {
  @IsUUID() plan_price_id: string;
  @IsIn(['MONTH', 'YEAR']) interval: 'MONTH' | 'YEAR';
}
