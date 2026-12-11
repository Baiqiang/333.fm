import { IsArray, IsDateString, IsOptional } from 'class-validator'

export class UpdateFunChallengeDto {
  @IsDateString()
  startTime: string

  @IsDateString()
  endTime: string

  @IsOptional()
  @IsArray()
  scrambles?: string[]
}
