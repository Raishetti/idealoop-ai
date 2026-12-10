import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { ListQueryDto } from '../../core/pagination';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimAll = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value);
export const RECOMMENDATIONS = ['APPROVE', 'REJECT', 'PARK', 'NEEDS_REVISION'] as const;

export class CriterionRatingDto {
  @ApiProperty() @IsString() @Matches(/^[A-Z][A-Z0-9_]{1,40}$/) code!: string;
  @ApiProperty({ minimum: 1, maximum: 5 }) @IsInt() @Min(1) @Max(5) rating!: number;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) comment?: string;
}

export class ReviewDraftDto {
  @ApiPropertyOptional({ enum: RECOMMENDATIONS }) @IsOptional() @IsIn(RECOMMENDATIONS as unknown as string[]) recommendation?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(5000) feedback?: string;
  @ApiPropertyOptional({ type: [CriterionRatingDto] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => CriterionRatingDto) criterionRatings?: CriterionRatingDto[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @Transform(trimAll) @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @Length(5, 500, { each: true }) revisionRequests?: string[];
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) committeeNote?: string;
}

export class ReviewSubmitDto {
  @ApiProperty({ enum: RECOMMENDATIONS }) @IsIn(RECOMMENDATIONS as unknown as string[]) recommendation!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(20, 5000) feedback!: string;
  @ApiPropertyOptional({ type: [CriterionRatingDto] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => CriterionRatingDto) criterionRatings?: CriterionRatingDto[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @Transform(trimAll) @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @Length(5, 500, { each: true }) revisionRequests?: string[];
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) committeeNote?: string;
}

export class DeclineDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 500) reason!: string;
}

export class AssignReviewersDto {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @IsUUID('all', { each: true }) reviewerIds!: string[];
  @ApiPropertyOptional({ enum: ['REVIEW', 'COMMITTEE'], default: 'REVIEW' }) @IsOptional() @IsIn(['REVIEW', 'COMMITTEE']) stage?: 'REVIEW' | 'COMMITTEE';
  @ApiPropertyOptional() @IsOptional() @IsDateString() dueAt?: string;
}

export class QueueQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ['OPEN', 'SUBMITTED', 'DECLINED', 'ALL'], default: 'OPEN' }) @IsOptional() @IsIn(['OPEN', 'SUBMITTED', 'DECLINED', 'ALL']) status?: string;
  @ApiPropertyOptional({ enum: ['REVIEW', 'COMMITTEE'] }) @IsOptional() @IsIn(['REVIEW', 'COMMITTEE']) stage?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() overdue?: boolean;
}

export class VoteSummaryDto {
  @ApiProperty() @IsInt() @Min(0) @Max(50) for!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(50) against!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(50) abstain!: number;
}

export class DecisionDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED', 'PARKED', 'NEEDS_REVISION'] }) @IsIn(['APPROVED', 'REJECTED', 'PARKED', 'NEEDS_REVISION']) decision!: 'APPROVED' | 'REJECTED' | 'PARKED' | 'NEEDS_REVISION';
  @ApiProperty() @Transform(trim) @IsString() @Length(20, 3000) rationale!: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) conditions?: string;
  @ApiPropertyOptional({ type: VoteSummaryDto }) @IsOptional() @ValidateNested() @Type(() => VoteSummaryDto) voteSummary?: VoteSummaryDto;
  @ApiPropertyOptional() @IsOptional() @IsUUID() implementationOwnerId?: string;
  @ApiPropertyOptional({ description: 'Required for PARKED (YYYY-MM-DD, in the future)' }) @IsOptional() @IsDateString() revisitOn?: string;
  @ApiPropertyOptional({ type: [String], description: 'For NEEDS_REVISION: specific changes the owner should make' }) @IsOptional() @Transform(trimAll) @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @Length(5, 500, { each: true }) revisionRequests?: string[];
}

export class ReopenDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 500) reason!: string;
}
