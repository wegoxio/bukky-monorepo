import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
  IsUUID,
} from 'class-validator';

const LOCAL_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ScheduleIntervalDto {
  @IsInt()
  @Min(0)
  @Max(6)
  day_of_week: number;

  @Matches(LOCAL_TIME_REGEX, {
    message: 'La hora de inicio debe tener el formato HH:mm',
  })
  start_time_local: string;

  @Matches(LOCAL_TIME_REGEX, {
    message: 'La hora de fin debe tener el formato HH:mm',
  })
  end_time_local: string;
}

export class SetEmployeeScheduleDto {
  @IsUUID('4')
  location_id: string;

  @IsOptional()
  @IsString()
  @Length(2, 64)
  schedule_timezone?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ScheduleIntervalDto)
  working_hours: ScheduleIntervalDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ScheduleIntervalDto)
  breaks?: ScheduleIntervalDto[];
}
