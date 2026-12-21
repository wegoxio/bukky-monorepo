import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUrl,
  Length,
} from 'class-validator';

export class CreateApiKeyDto {
  @IsString() @Length(2, 100) name: string;
  @IsString() @Length(5, 500) note: string;
  @IsOptional() @IsDateString() expires_at?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUrl({ require_tld: false }, { each: true })
  allowed_origins?: string[];
}
