import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { Paginated } from '../common/http';

export class ListQueryDto {
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  pageSize = 20;

  @ApiPropertyOptional({ description: 'field or -field (whitelisted per endpoint)' })
  @IsOptional() @IsString() @Matches(/^-?[a-zA-Z]+$/)
  sort?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200)
  q?: string;
}

export function paginate<T>(items: T[], total: number, page: number, pageSize: number): Paginated<T> {
  return { items, meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
}

/** Resolves a whitelisted sort param to "column DIR". */
export function sortClause(sort: string | undefined, allowed: Record<string, string>, fallback: string): string {
  if (!sort) return fallback;
  const desc = sort.startsWith('-');
  const col = allowed[desc ? sort.slice(1) : sort];
  return col ? `${col} ${desc ? 'DESC' : 'ASC'} NULLS LAST` : fallback;
}
