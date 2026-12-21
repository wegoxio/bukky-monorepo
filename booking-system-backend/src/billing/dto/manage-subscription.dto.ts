import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ManageSubscriptionDto {
  @IsIn(['CREATE_RENEWAL_INVOICE', 'CANCEL_AT_PERIOD_END', 'CANCEL_NOW', 'EXTEND'])
  action: 'CREATE_RENEWAL_INVOICE' | 'CANCEL_AT_PERIOD_END' | 'CANCEL_NOW' | 'EXTEND';

  @IsOptional() @IsInt() @Min(1) @Max(365) days?: number;
  @IsString() @MaxLength(500) reason: string;
}
