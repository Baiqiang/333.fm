import { Transform } from 'class-transformer'
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsTimeZone, Max, Min } from 'class-validator'

import { CompetitionType } from '@/entities/competitions.entity'

import { PaginationDto } from '../dtos/pagination.dto'

export class SearchDto {
  @IsString()
  @IsOptional()
  q?: string

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  @Transform(({ value }) => parseInt(value))
  limit?: number = 5
}

export class SearchSubmissionsDto extends PaginationDto {
  @IsString()
  @IsOptional()
  q?: string

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value }) => parseInt(value))
  minMoves?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value }) => parseInt(value))
  maxMoves?: number

  @IsOptional()
  @IsString()
  startDate?: string

  @IsOptional()
  @IsString()
  endDate?: string

  /** Only submissions with a step analysis. */
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  analyzed?: boolean

  @IsOptional()
  @IsInt()
  @Transform(({ value }) => parseInt(value))
  userId?: number

  /** IANA timezone the start and end dates are in. */
  @IsOptional()
  @IsTimeZone()
  tz?: string
}

export class SearchSubmissionFacetsDto extends SearchSubmissionsDto {
  /** Comma-separated facets to return in full instead of their top values. */
  @IsOptional()
  @IsString()
  expand?: string

  /** Also return move count distributions. */
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  distribution?: boolean
}

export class SearchScramblesDto extends PaginationDto {
  @IsString()
  @IsOptional()
  q?: string

  @IsOptional()
  @IsString()
  startDate?: string

  @IsOptional()
  @IsString()
  endDate?: string
}

export class SearchCompetitionsDto extends PaginationDto {
  @IsString()
  @IsOptional()
  q?: string

  @IsOptional()
  @IsEnum(CompetitionType)
  @Transform(({ value }) => parseInt(value))
  type?: CompetitionType

  @IsOptional()
  @IsString()
  startDate?: string

  @IsOptional()
  @IsString()
  endDate?: string
}
