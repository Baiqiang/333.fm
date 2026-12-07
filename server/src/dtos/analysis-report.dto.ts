import { IsOptional, IsString, MaxLength } from 'class-validator'

export class AnalysisReportDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string
}
