import { Transform } from 'class-transformer'
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator'

import { PaginationDto } from './pagination.dto'

export class AnalysisReportDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string
}

export class AnalysisReportsQueryDto extends PaginationDto {
  /** Only resolved or only unresolved reports; all of them when omitted. */
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  resolved?: boolean
}

export class ResolveAnalysisReportDto {
  @IsBoolean()
  resolved: boolean
}
