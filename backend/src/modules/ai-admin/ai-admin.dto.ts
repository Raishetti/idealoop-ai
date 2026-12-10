import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID,
  Length, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { ListQueryDto } from '../../core/pagination';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export const CONTEXT_SOURCES = ['IDEA_CORE', 'EVALUATION_RUBRIC', 'STRATEGIC_THEMES', 'SIMILAR_IDEAS', 'DEPARTMENT_PROFILE', 'CATEGORY_CONTEXT'] as const;
export const OUTPUT_SCHEMAS: Record<string, 'EVALUATOR' | 'SYSTEM'> = {
  'agent-evaluation.v1': 'EVALUATOR',
  'category-classification.v1': 'SYSTEM',
  'evaluation-synthesis.v1': 'SYSTEM',
  'duplicate-adjudication.v1': 'SYSTEM',
  'improvement-suggestions.v1': 'SYSTEM',
};

// ───────────── agents ─────────────
export class CriterionRoleDto {
  @ApiProperty() @IsString() @Matches(/^[A-Z][A-Z0-9_]{1,40}$/) code!: string;
  @ApiProperty({ enum: ['PRIMARY', 'SUPPORTING'] }) @IsIn(['PRIMARY', 'SUPPORTING']) role!: 'PRIMARY' | 'SUPPORTING';
}

export class CustomFieldDto {
  @ApiProperty() @IsString() @Matches(/^[a-z][a-zA-Z0-9]{1,30}$/) key!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 60) label!: string;
  @ApiProperty({ enum: ['string', 'number', 'enum'] }) @IsIn(['string', 'number', 'enum']) type!: 'string' | 'number' | 'enum';
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMinSize(2) @ArrayMaxSize(10) @IsString({ each: true }) @Length(1, 40, { each: true }) enumValues?: string[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() required?: boolean;
}

export class ModelParamsDto {
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(2) temperature?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(100) @Max(32000) maxOutputTokens?: number;
}

export class AgentVersionConfigDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(20, 1000) responsibilities?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(50, 8000) systemInstructions?: string;
  @ApiPropertyOptional({ type: [CriterionRoleDto] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => CriterionRoleDto) criteria?: CriterionRoleDto[];
  @ApiPropertyOptional({ enum: CONTEXT_SOURCES, isArray: true }) @IsOptional() @IsArray() @IsIn(CONTEXT_SOURCES as unknown as string[], { each: true }) contextSources?: string[];
  @ApiPropertyOptional() @IsOptional() @IsIn(Object.keys(OUTPUT_SCHEMAS)) outputSchemaKey?: string;
  @ApiPropertyOptional({ type: [CustomFieldDto] }) @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => CustomFieldDto) customFindingsFields?: CustomFieldDto[];
  @ApiPropertyOptional({ type: ModelParamsDto }) @IsOptional() @ValidateNested() @Type(() => ModelParamsDto) modelParams?: ModelParamsDto;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(5000) @Max(120000) timeoutMs?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(3) maxRetries?: number;
}

export class CreateAgentDto {
  @ApiProperty() @IsString() @Matches(/^[a-z][a-z0-9-]{2,60}$/) slug!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(3, 80) name!: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) description?: string;
  @ApiPropertyOptional({ default: 50 }) @IsOptional() @IsInt() @Min(1) @Max(100) priority?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isBaseline?: boolean;
  @ApiProperty() @IsUUID() primaryModelId!: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(3) @IsUUID('all', { each: true }) fallbackModelIds?: string[];
  // New agents are evaluators; system agents are code-registered and seeded (agent-model-management §2).
  @ApiProperty() @Transform(trim) @IsString() @Length(20, 1000) responsibilities!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(50, 8000) systemInstructions!: string;
  @ApiProperty({ type: [CriterionRoleDto] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => CriterionRoleDto) criteria!: CriterionRoleDto[];
  @ApiPropertyOptional({ enum: CONTEXT_SOURCES, isArray: true }) @IsOptional() @IsArray() @IsIn(CONTEXT_SOURCES as unknown as string[], { each: true }) contextSources?: string[];
  @ApiPropertyOptional() @IsOptional() @IsIn(Object.keys(OUTPUT_SCHEMAS)) outputSchemaKey?: string;
  @ApiPropertyOptional({ type: [CustomFieldDto] }) @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => CustomFieldDto) customFindingsFields?: CustomFieldDto[];
  @ApiPropertyOptional({ type: ModelParamsDto }) @IsOptional() @ValidateNested() @Type(() => ModelParamsDto) modelParams?: ModelParamsDto;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(5000) @Max(120000) timeoutMs?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(3) maxRetries?: number;
}

export class UpdateAgentDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(3, 80) name?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(100) priority?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isBaseline?: boolean;
}

export class ModelAssignmentDto {
  @ApiProperty() @IsUUID() primaryModelId!: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(3) @IsUUID('all', { each: true }) fallbackModelIds?: string[];
  @ApiPropertyOptional({ type: ModelParamsDto }) @IsOptional() @ValidateNested() @Type(() => ModelParamsDto) modelParams?: ModelParamsDto;
}

export class PublishDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 500) changeNote!: string;
  @ApiPropertyOptional({ description: 'Publish without a passing test; audit-logged' }) @IsOptional() @Transform(trim) @IsString() @Length(20, 500) overrideReason?: string;
}

export class AgentTestDto {
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) versionNumber?: number;
  @ApiPropertyOptional() @IsOptional() @IsUUID() sampleIdeaId?: string;
  @ApiPropertyOptional({ description: 'First line is the title' }) @IsOptional() @Transform(trim) @IsString() @Length(20, 6000) ideaText?: string;
}

export class ReasonDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(10, 500) reason?: string;
}

export class AgentListQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ['EVALUATOR', 'SYSTEM'] }) @IsOptional() @IsIn(['EVALUATOR', 'SYSTEM']) kind?: string;
  @ApiPropertyOptional({ enum: ['DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED'] }) @IsOptional() @IsIn(['DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED']) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string;
}

export class ExecutionQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ['EVALUATION', 'TEST'] }) @IsOptional() @IsIn(['EVALUATION', 'TEST']) purpose?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['SUCCEEDED', 'INVALID_OUTPUT', 'TIMEOUT', 'RATE_LIMITED', 'PROVIDER_ERROR', 'MODEL_UNAVAILABLE', 'CANCELLED']) outcome?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}

// ───────────── providers and models ─────────────
export class CreateProviderDto {
  @ApiProperty() @IsString() @Matches(/^[a-z][a-z0-9-]{2,40}$/) key!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(2, 80) displayName!: string;
  @ApiProperty({ enum: ['ANTHROPIC', 'OPENAI_COMPATIBLE', 'GEMINI', 'GROK', 'OPENROUTER'] }) @IsIn(['ANTHROPIC', 'OPENAI_COMPATIBLE', 'GEMINI', 'GROK', 'OPENROUTER']) adapterType!: 'ANTHROPIC' | 'OPENAI_COMPATIBLE' | 'GEMINI' | 'GROK' | 'OPENROUTER';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) baseUrl?: string | null;
  @ApiProperty({ enum: ['ENV', 'ENCRYPTED_DB'] }) @IsIn(['ENV', 'ENCRYPTED_DB']) credentialSource!: 'ENV' | 'ENCRYPTED_DB';
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^[A-Z][A-Z0-9_]{2,63}$/) credentialEnvVar?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(100000) rateLimitRpm?: number | null;
}

export class UpdateProviderDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(2, 80) displayName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) baseUrl?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsIn(['ENV', 'ENCRYPTED_DB']) credentialSource?: 'ENV' | 'ENCRYPTED_DB';
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^[A-Z][A-Z0-9_]{2,63}$/) credentialEnvVar?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(100000) rateLimitRpm?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isEnabled?: boolean;
}

export class CredentialDto {
  @ApiProperty({ writeOnly: true }) @IsString() @Length(8, 500) value!: string;
}

export class CapabilitiesDto {
  @ApiProperty({ enum: ['TOOL_USE', 'JSON_SCHEMA', 'JSON_PROMPT', 'NONE'] }) @IsIn(['TOOL_USE', 'JSON_SCHEMA', 'JSON_PROMPT', 'NONE']) structuredOutput!: string;
  @ApiProperty() @IsBoolean() supportsSystemPrompt!: boolean;
  @ApiProperty() @IsBoolean() supportsTemperature!: boolean;
  @ApiPropertyOptional({ type: [Number] }) @IsOptional() @IsArray() @ArrayMinSize(2) @ArrayMaxSize(2) @IsNumber({}, { each: true }) temperatureRange?: [number, number];
  @ApiProperty() @IsInt() @Min(1000) @Max(10_000_000) maxContextTokens!: number;
  @ApiProperty() @IsInt() @Min(100) @Max(1_000_000) maxOutputTokens!: number;
}

export class PricingDto {
  @ApiProperty() @IsNumber() @Min(0) inputPerMillion!: number;
  @ApiProperty() @IsNumber() @Min(0) outputPerMillion!: number;
  @ApiProperty() @IsString() @Matches(/^[A-Z]{3}$/) currency!: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() asOf?: string;
}

export class CreateModelDto {
  @ApiProperty() @IsUUID() providerId!: string;
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9._:/@-]{1,120}$/) modelKey!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(2, 80) displayName!: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['FAST', 'BALANCED', 'REASONING']) tier?: string;
  @ApiProperty({ type: CapabilitiesDto }) @ValidateNested() @Type(() => CapabilitiesDto) capabilities!: CapabilitiesDto;
  @ApiPropertyOptional({ type: ModelParamsDto }) @IsOptional() @ValidateNested() @Type(() => ModelParamsDto) defaultParams?: ModelParamsDto;
  @ApiPropertyOptional({ type: PricingDto }) @IsOptional() @ValidateNested() @Type(() => PricingDto) pricing?: PricingDto | null;
}

export class UpdateModelDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^[A-Za-z0-9._:/@-]{1,120}$/) modelKey?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(2, 80) displayName?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['FAST', 'BALANCED', 'REASONING']) tier?: string;
  @ApiPropertyOptional({ type: CapabilitiesDto }) @IsOptional() @ValidateNested() @Type(() => CapabilitiesDto) capabilities?: CapabilitiesDto;
  @ApiPropertyOptional({ type: ModelParamsDto }) @IsOptional() @ValidateNested() @Type(() => ModelParamsDto) defaultParams?: ModelParamsDto;
  @ApiPropertyOptional({ type: PricingDto }) @IsOptional() @ValidateNested() @Type(() => PricingDto) pricing?: PricingDto | null;
  @ApiPropertyOptional({ enum: ['ENABLED', 'DISABLED'] }) @IsOptional() @IsIn(['ENABLED', 'DISABLED']) status?: 'ENABLED' | 'DISABLED';
}

export class RangeQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}

export class UsageQueryDto extends RangeQueryDto {
  @ApiPropertyOptional({ enum: ['model', 'agent', 'provider', 'purpose', 'day'] }) @IsOptional() @IsIn(['model', 'agent', 'provider', 'purpose', 'day']) groupBy?: string;
}

// ───────────── categories ─────────────
export class CreateCategoryDto {
  @ApiProperty() @IsString() @Matches(/^[A-Z][A-Z0-9_]{2,40}$/) code!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(2, 60) name!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 500) description!: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @Length(2, 40, { each: true }) keywords?: string[];
  @ApiPropertyOptional() @IsOptional() @IsObject() departmentPriors?: Record<string, number>;
  @ApiPropertyOptional({ enum: ['AUTOMATIC', 'HYBRID'] }) @IsOptional() @IsIn(['AUTOMATIC', 'HYBRID']) selectionMode?: 'AUTOMATIC' | 'HYBRID';
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(/^[A-Z][A-Z0-9_]{1,40}$/, { each: true }) mandatoryCriteria?: string[];
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000) displayOrder?: number;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(2, 60) name?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(10, 500) description?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @Length(2, 40, { each: true }) keywords?: string[];
  @ApiPropertyOptional() @IsOptional() @IsObject() departmentPriors?: Record<string, number>;
  @ApiPropertyOptional({ enum: ['AUTOMATIC', 'HYBRID'] }) @IsOptional() @IsIn(['AUTOMATIC', 'HYBRID']) selectionMode?: 'AUTOMATIC' | 'HYBRID';
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(/^[A-Z][A-Z0-9_]{1,40}$/, { each: true }) mandatoryCriteria?: string[];
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000) displayOrder?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class CategoryAgentDto {
  @ApiProperty() @IsUUID() agentId!: string;
  @ApiProperty({ enum: ['MANDATORY', 'DEFAULT', 'OPTIONAL'] }) @IsIn(['MANDATORY', 'DEFAULT', 'OPTIONAL']) role!: 'MANDATORY' | 'DEFAULT' | 'OPTIONAL';
}

export class CategoryAgentsDto {
  @ApiProperty({ type: [CategoryAgentDto] }) @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => CategoryAgentDto) agents!: CategoryAgentDto[];
}

// ───────────── configuration ─────────────
export class CriterionUpdateDto {
  @ApiProperty() @IsString() @Matches(/^[A-Z][A-Z0-9_]{1,40}$/) code!: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(3, 80) name?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(10, 500) description?: string;
  @ApiProperty() @IsNumber() @Min(0) @Max(100) weight!: number;
  @ApiPropertyOptional({ description: 'Keys "1".."5"' }) @IsOptional() @IsObject() rubric?: Record<string, string>;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class CriteriaUpdateDto {
  @ApiProperty({ type: [CriterionUpdateDto] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => CriterionUpdateDto) criteria!: CriterionUpdateDto[];
}

export class ThemeDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(3, 100) name!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 1000) description!: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000) displayOrder?: number;
}

export class ThemeUpdateDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(3, 100) name?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(10, 1000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000) displayOrder?: number;
}

export class SettingsUpdateDto {
  @ApiProperty({ description: 'Map of setting key → new value' }) @IsObject() values!: Record<string, unknown>;
}

export class AuditQueryDto extends ListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) entityType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) entityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() actorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) action?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}
