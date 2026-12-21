import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export class ListCustomersQueryDto {
  @IsOptional()
  @IsUUID('4')
  location_id?: string;
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsIn(['frequent', 'recent', 'spent', 'name'])
  sort?: 'frequent' | 'recent' | 'spent' | 'name' = 'frequent';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
