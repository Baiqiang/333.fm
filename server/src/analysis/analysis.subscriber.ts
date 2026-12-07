import { Injectable } from '@nestjs/common'
import { DataSource, EntitySubscriberInterface, InsertEvent, UpdateEvent } from 'typeorm'

import { Submissions } from '@/entities/submissions.entity'

import { AnalysisService } from './analysis.service'

const ANALYZED_COLUMNS = ['comment', 'solution', 'phase', 'moves', 'scrambleId']

/** Re-analyzes submissions saved through repositories. `update()` / query builder writes are not seen. */
@Injectable()
export class AnalysisSubscriber implements EntitySubscriberInterface<Submissions> {
  constructor(
    dataSource: DataSource,
    private readonly analysisService: AnalysisService,
  ) {
    dataSource.subscribers.push(this)
  }

  listenTo() {
    return Submissions
  }

  afterInsert(event: InsertEvent<Submissions>) {
    if (event.entity.id && event.entity.comment?.trim()) void this.analysisService.enqueue(event.entity.id)
  }

  afterUpdate(event: UpdateEvent<Submissions>) {
    const id = (event.entity as Submissions | undefined)?.id ?? event.databaseEntity?.id
    if (id && event.updatedColumns.some(c => ANALYZED_COLUMNS.includes(c.propertyName)))
      void this.analysisService.enqueue(id)
  }
}
