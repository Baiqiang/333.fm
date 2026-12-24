import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiQuery } from '@nestjs/swagger'

import { CurrentUser } from '@/auth/decorators/current-user.decorator'
import { Roles } from '@/auth/decorators/roles.decorator'
import { Role } from '@/auth/enums/role.enum'
import { JwtAuthGuard } from '@/auth/guards/jwt.guard'
import { JwtRequiredGuard } from '@/auth/guards/jwt-required.guard'
import { RolesGuard } from '@/auth/guards/roles.guard'
import { AnalysisReportDto, AnalysisReportsQueryDto, ResolveAnalysisReportDto } from '@/dtos/analysis-report.dto'
import { Users } from '@/entities/users.entity'

import { AnalysisService, RADAR_MAX_MOVES, REANALYZE_OPTIONS } from './analysis.service'

const MAX_IDS = 200
const RADAR_MOVES_RANGE = [16, 80]

@Controller('analysis')
export class AnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  @Get('stats')
  getStats() {
    return this.analysisService.getStats()
  }

  @Get('radar')
  getRadar(@Query('maxMoves') maxMoves?: string, @Query('userId') userId?: string) {
    const max = Number(maxMoves)
    return this.analysisService.getRadar(
      Number.isInteger(max) && max >= RADAR_MOVES_RANGE[0] && max <= RADAR_MOVES_RANGE[1] ? max : RADAR_MAX_MOVES,
      userId ? Number(userId) : undefined,
    )
  }

  @Get('reports')
  @UseGuards(JwtRequiredGuard, RolesGuard)
  @Roles(Role.Admin)
  @ApiBearerAuth()
  @ApiQuery({ type: AnalysisReportsQueryDto })
  getReports(@Query() { limit, page, resolved }: AnalysisReportsQueryDto) {
    return this.analysisService.getReports({ limit, page }, resolved)
  }

  @Post('reports/:id/resolve')
  @UseGuards(JwtRequiredGuard, RolesGuard)
  @Roles(Role.Admin)
  @ApiBearerAuth()
  resolveReport(@Param('id', ParseIntPipe) id: number, @Body() { resolved }: ResolveAnalysisReportDto) {
    return this.analysisService.resolveReport(id, resolved)
  }

  @Post(':id/reanalyze')
  @UseGuards(JwtRequiredGuard, RolesGuard)
  @Roles(Role.Admin)
  @ApiBearerAuth()
  async reanalyze(@Param('id', ParseIntPipe) id: number) {
    return { analysis: await this.analysisService.analyze(id, REANALYZE_OPTIONS) }
  }

  @Post(':id/report')
  @UseGuards(JwtRequiredGuard)
  report(@CurrentUser() user: Users, @Param('id', ParseIntPipe) id: number, @Body() { note }: AnalysisReportDto) {
    return this.analysisService.report(id, user, note)
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  getAnalyses(@CurrentUser() user: Users | undefined, @Query('ids') ids = '') {
    const list = [
      ...new Set(
        ids
          .split(',')
          .map(Number)
          .filter(id => Number.isInteger(id) && id > 0),
      ),
    ].slice(0, MAX_IDS)
    return this.analysisService.getAnalyses(list, user)
  }
}
