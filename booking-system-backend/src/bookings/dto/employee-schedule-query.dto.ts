import { IsUUID } from 'class-validator';

export class EmployeeScheduleQueryDto {
  @IsUUID('4')
  location_id: string;
}
