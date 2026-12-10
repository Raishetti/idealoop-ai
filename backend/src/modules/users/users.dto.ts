import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { ListQueryDto } from '../../core/pagination';
import { PASSWORD_MESSAGE, PASSWORD_RULE } from '../auth/auth.dto';

export const ROLE_CODES = ['EMPLOYEE', 'REVIEWER', 'COMMITTEE', 'IMPLEMENTATION_OWNER', 'ADMIN'] as const;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UserListQueryDto extends ListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() departmentId?: string;
  @ApiPropertyOptional({ enum: ROLE_CODES }) @IsOptional() @IsIn(ROLE_CODES) role?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() isActive?: boolean;
}

export class CreateUserDto {
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(2, 120) fullName!: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(120) jobTitle?: string;
  @ApiProperty() @IsUUID() departmentId!: string;
  @ApiProperty({ description: 'Temporary password' }) @IsString() @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE }) password!: string;
  @ApiPropertyOptional({ enum: ROLE_CODES, isArray: true }) @IsOptional() @IsArray() @ArrayMaxSize(5) @IsIn(ROLE_CODES, { each: true }) roles?: string[];
}

export class UpdateUserDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(2, 120) fullName?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(120) jobTitle?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() departmentId?: string;
}

export class SetRolesDto {
  @ApiProperty({ enum: ROLE_CODES, isArray: true }) @IsArray() @ArrayMaxSize(5) @IsIn(ROLE_CODES, { each: true }) roles!: string[];
}

export class SetStatusDto {
  @ApiProperty() @IsBoolean() isActive!: boolean;
}

export class SetPermissionsDto {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) @Matches(/^[a-z_]+:[a-z_]+$/, { each: true })
  permissions!: string[];
}

export class DepartmentDto {
  @ApiProperty() @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value)) @Matches(/^[A-Z][A-Z0-9_]{1,19}$/) code!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(2, 80) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) description?: string;
}

export class UpdateDepartmentDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(2, 80) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsUUID() headUserId?: string | null;
}
