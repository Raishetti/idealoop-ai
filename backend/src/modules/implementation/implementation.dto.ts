import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUrl, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { ListQueryDto } from '../../core/pagination';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const FINITE = { allowNaN: false, allowInfinity: false };

export class MilestoneDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(3, 200) title!: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() dueDate?: string;
  @ApiPropertyOptional({ minimum: 1, maximum: 10, default: 1 }) @IsOptional() @IsInt() @Min(1) @Max(10) weight?: number;
  @ApiPropertyOptional() @IsOptional() @IsUUID() ownerId?: string;
}

export class MilestoneUpdateDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(3, 200) title?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() dueDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(10) weight?: number;
  @ApiPropertyOptional({ enum: ['NOT_STARTED', 'IN_PROGRESS', 'DONE', 'BLOCKED', 'CANCELLED'] }) @IsOptional() @IsIn(['NOT_STARTED', 'IN_PROGRESS', 'DONE', 'BLOCKED', 'CANCELLED']) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() ownerId?: string;
}

export const METRIC_TYPES = ['TIME_SAVED', 'COST_SAVED', 'REVENUE', 'ERROR_REDUCTION', 'COMPLIANCE', 'SATISFACTION', 'OTHER'];

export class MetricDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(3, 150) name!: string;
  @ApiProperty({ enum: METRIC_TYPES }) @IsIn(METRIC_TYPES) metricType!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 40) unit!: string;
  @ApiProperty({ enum: ['INCREASE', 'DECREASE'] }) @IsIn(['INCREASE', 'DECREASE']) direction!: 'INCREASE' | 'DECREASE';
  @ApiProperty({ enum: ['SUM', 'LATEST'] }) @IsIn(['SUM', 'LATEST']) aggregation!: 'SUM' | 'LATEST';
  @ApiPropertyOptional() @IsOptional() @IsNumber(FINITE) baselineValue?: number | null;
  @ApiProperty() @IsNumber(FINITE) plannedValue!: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() targetDate?: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(5, 500) measurementMethod!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() sourceSuggestionId?: string | null;
}

export class MetricUpdateDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(3, 150) name?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(1, 40) unit?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber(FINITE) baselineValue?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsNumber(FINITE) plannedValue?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() targetDate?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(5, 500) measurementMethod?: string;
  @ApiPropertyOptional({ description: 'Required when the planned value changes' }) @IsOptional() @Transform(trim) @IsString() @Length(10, 500) changeReason?: string;
}

export class CreateProjectDto {
  @ApiPropertyOptional({ description: 'Defaults to the owner named in the approval' }) @IsOptional() @IsUUID() ownerId?: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(5, 200) title!: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) objective?: string;
  @ApiProperty() @IsDateString() startDate!: string;
  @ApiProperty() @IsDateString() targetEndDate!: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber(FINITE) @Min(0) @Max(1e12) budgetPlanned?: number;
  @ApiPropertyOptional({ type: [MilestoneDto] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => MilestoneDto) milestones?: MilestoneDto[];
  @ApiPropertyOptional({ type: [MetricDto] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => MetricDto) metrics?: MetricDto[];
}

export class UpdateProjectDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(5, 200) title?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) objective?: string;
  @ApiPropertyOptional({ enum: ['PLANNED', 'ACTIVE', 'ON_HOLD'] }) @IsOptional() @IsIn(['PLANNED', 'ACTIVE', 'ON_HOLD']) status?: string;
  @ApiPropertyOptional({ enum: ['ON_TRACK', 'AT_RISK', 'OFF_TRACK'] }) @IsOptional() @IsIn(['ON_TRACK', 'AT_RISK', 'OFF_TRACK']) health?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() startDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() targetEndDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber(FINITE) @Min(0) @Max(1e12) budgetPlanned?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber(FINITE) @Min(0) @Max(1e12) budgetActual?: number;
  @ApiPropertyOptional({ description: 'Reassign (needs implementation:assign)' }) @IsOptional() @IsUUID() ownerId?: string;
}

export class ProjectUpdateDto {
  @ApiProperty({ enum: ['PROGRESS', 'RISK', 'BLOCKER'] }) @IsIn(['PROGRESS', 'RISK', 'BLOCKER']) updateType!: 'PROGRESS' | 'RISK' | 'BLOCKER';
  @ApiProperty() @Transform(trim) @IsString() @Length(5, 3000) body!: string;
  @ApiPropertyOptional({ enum: ['ON_TRACK', 'AT_RISK', 'OFF_TRACK'], description: 'Sets the project health' }) @IsOptional() @IsIn(['ON_TRACK', 'AT_RISK', 'OFF_TRACK']) health?: string;
}

export class CancelProjectDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(20, 1000) reason!: string;
}

export class MeasurementDto {
  @ApiProperty() @IsDateString() measuredOn!: string;
  @ApiProperty() @IsNumber(FINITE) actualValue!: number;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsUrl({ protocols: ['https', 'http'], require_protocol: true }) @MaxLength(500) evidenceUrl?: string;
}

export class ProjectListQueryDto extends ListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsIn(['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['ON_TRACK', 'AT_RISK', 'OFF_TRACK']) health?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() mine?: boolean;
}
