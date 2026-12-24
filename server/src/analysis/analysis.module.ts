import { BullModule } from '@nestjs/bull'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { AuthModule } from '@/auth/auth.module'
import { AnalysisReports } from '@/entities/analysis-reports.entity'
import { DRTriggers } from '@/entities/dr-triggers.entity'
import { Notifications } from '@/entities/notifications.entity'
import { SubmissionAnalyses } from '@/entities/submission-analyses.entity'
import { Submissions } from '@/entities/submissions.entity'

import { AnalysisController } from './analysis.controller'
import { AnalysisProcessor } from './analysis.processor'
import { AnalysisService } from './analysis.service'
import { AnalysisSubscriber } from './analysis.subscriber'

@Module({
  imports: [
    TypeOrmModule.forFeature([SubmissionAnalyses, Submissions, DRTriggers, AnalysisReports, Notifications]),
    BullModule.registerQueue({ name: 'analysis' }),
    AuthModule,
  ],
  controllers: [AnalysisController],
  providers: [AnalysisService, AnalysisProcessor, AnalysisSubscriber],
  exports: [AnalysisService],
})
export class AnalysisModule {}
