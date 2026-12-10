import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min,
} from 'class-validator';
import { ListQueryDto } from '../../core/pagination';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toArray = ({ value }: { value: unknown }) => (value === undefined ? undefined : Array.isArray(value) ? value : String(value).split(','));
export const IDEA_STATUSES = [
  'DRAFT', 'SUBMITTED', 'AI_EVALUATED', 'UNDER_REVIEW', 'NEEDS_REVISION', 'COMMITTEE_REVIEW',
  'APPROVED', 'REJECTED', 'PARKED', 'IN_IMPLEMENTATION', 'COMPLETED', 'MERGED', 'WITHDRAWN',
];

class IdeaContentDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(5000) description?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) problemStatement?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(3000) proposedSolution?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) expectedImpact?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) targetUsers?: string;
  @ApiPropertyOptional({ enum: ['S', 'M', 'L', 'XL'] }) @IsOptional() @IsIn(['S', 'M', 'L', 'XL']) estimatedEffort?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() departmentId?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(/^[a-z0-9-]{1,40}$/, { each: true }) tags?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(3) @IsUUID('all', { each: true }) categoryHints?: string[];
}

export class CreateIdeaDto extends IdeaContentDto {
  @ApiProperty({ example: 'AI-Assisted Database Migration Reviewer' }) @Transform(trim) @IsString() @Length(5, 150) title!: string;
}

export class UpdateIdeaDto extends IdeaContentDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(5, 150) title?: string;
  @ApiProperty({ description: 'Optimistic lock: value from the last read' }) @Type(() => Number) @IsInt() @Min(0) rowVersion!: number;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) changeSummary?: string;
}

export class SubmitIdeaDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) changeSummary?: string;
}

export class ReasonDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 1000) reason!: string;
}

export class IdeaListQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ['mine', 'visible'] }) @IsOptional() @IsIn(['mine', 'visible']) scope?: 'mine' | 'visible';
  @ApiPropertyOptional({ isArray: true, enum: IDEA_STATUSES }) @IsOptional() @Transform(toArray) @IsArray() @IsIn(IDEA_STATUSES, { each: true }) status?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @Transform(toArray) @IsArray() @IsUUID('all', { each: true }) departmentId?: string[];
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100) minScore?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100) maxScore?: number;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() needsClarification?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string;
}

export class CreateLinkDto {
  @ApiProperty() @IsUUID() targetIdeaId!: string;
  @ApiProperty({ enum: ['RELATED', 'DEPENDS_ON'] }) @IsIn(['RELATED', 'DEPENDS_ON']) linkType!: 'RELATED' | 'DEPENDS_ON';
  @ApiPropertyOptional() @IsOptional() @IsUUID() similarityId?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string;
}

export class MergeDto {
  @ApiProperty() @IsUUID() targetIdeaId!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() similarityId?: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 1000) reason!: string;
}
