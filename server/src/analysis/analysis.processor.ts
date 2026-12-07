import { Process, Processor } from '@nestjs/bull'
import { Job } from 'bull'

import { AnalysisJob, AnalysisService } from './analysis.service'

@Processor('analysis')
export class AnalysisProcessor {
  constructor(private readonly analysisService: AnalysisService) {}

  @Process()
  async handle(job: Job<AnalysisJob>) {
    await this.analysisService.analyze(job.data.submissionId)
  }
}
