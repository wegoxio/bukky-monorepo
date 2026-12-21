import { ArrayUnique, IsArray, IsUUID } from 'class-validator';

export class UpdateLocationAssignmentsDto {
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  service_ids: string[];

  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  employee_ids: string[];
}
