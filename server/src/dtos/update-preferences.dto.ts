import { Type } from 'class-transformer'
import { IsIn, IsOptional, Matches, ValidateNested } from 'class-validator'

import { SCRAMBLE_CUBE_MODES, ScrambleCubeMode } from '@/entities/users.entity'

const HEX_COLOR = /^#[\da-f]{6}$/i

export class CubeColorsDto {
  @IsOptional()
  @Matches(HEX_COLOR)
  U?: string

  @IsOptional()
  @Matches(HEX_COLOR)
  D?: string

  @IsOptional()
  @Matches(HEX_COLOR)
  L?: string

  @IsOptional()
  @Matches(HEX_COLOR)
  R?: string

  @IsOptional()
  @Matches(HEX_COLOR)
  F?: string

  @IsOptional()
  @Matches(HEX_COLOR)
  B?: string
}

export class UpdatePreferencesDto {
  @IsOptional()
  @IsIn(SCRAMBLE_CUBE_MODES)
  scrambleCubeMode?: ScrambleCubeMode

  @IsOptional()
  @ValidateNested()
  @Type(() => CubeColorsDto)
  cubeColors?: CubeColorsDto
}
