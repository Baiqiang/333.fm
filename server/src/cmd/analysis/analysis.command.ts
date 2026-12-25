import { DNF } from '@333fm/utils'
import { Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { spawn } from 'child_process'
import { Command, CommandRunner } from 'nest-commander'
import { Repository } from 'typeorm'

import { ANALYSIS_VERSION, AnalysisService, REANALYZE_OPTIONS } from '@/analysis/analysis.service'
import { Submissions } from '@/entities/submissions.entity'

const BATCH_SIZE = 1000

@Command({ name: 'analysis', description: 'Solution step analysis' })
export class AnalysisCommand extends CommandRunner {
  private readonly logger = new Logger(AnalysisCommand.name)

  constructor(
    private readonly analysisService: AnalysisService,
    @InjectRepository(Submissions)
    private readonly submissionsRepository: Repository<Submissions>,
  ) {
    super()
  }

  async run(passedParam: string[]): Promise<void> {
    switch (passedParam[0]) {
      case 'backfill': {
        const force = passedParam.includes('force')
        const option = (name: string) => passedParam.find(p => p.startsWith(`${name}=`))?.slice(name.length + 1)
        const ids = option('ids')
        const jobs = Number(option('jobs') ?? 1)
        if (ids) await this.reanalyze(ids)
        else if (jobs > 1) await this.spawnShards(jobs, force)
        else await this.backfill(force, option('shard'))
        break
      }
      case 'one': {
        const result = await this.analysisService.analyze(Number(passedParam[1]), { drFinishTimeLimit: 10000 })
        this.logger.log(JSON.stringify(result, null, 2))
        break
      }
      default:
        this.logger.warn(
          'Usage: pnpm cmd -- analysis backfill [force] [jobs=N] | backfill ids=1,2,3 | one <submissionId>',
        )
        break
    }
  }

  /** Re-analyzes the given submissions regardless of their current version, e.g. after a reported mistake. */
  private async reanalyze(ids: string) {
    const list = [...new Set(ids.split(',').map(Number))].filter(id => Number.isInteger(id) && id > 0)
    let stored = 0
    for (const id of list) {
      try {
        const result = await this.analysisService.analyze(id, REANALYZE_OPTIONS)
        if (result) stored++
        this.logger.log(`#${id}: ${result ? `${result.outcome}, v${result.parserVersion}` : 'removed'}`)
      } catch (e) {
        this.logger.error(`#${id}: ${e}`)
      }
    }
    this.logger.log(`Done. Processed ${list.length}, stored ${stored}`)
  }

  /** Runs the backfill in `jobs` processes, each taking the submissions with `id % jobs` equal to its index. */
  private async spawnShards(jobs: number, force: boolean) {
    const script = process.argv.slice(1, process.argv.indexOf('analysis'))
    const results = await Promise.all(
      Array.from(
        { length: jobs },
        (_, i) =>
          new Promise<number | null>(resolve => {
            const args = [...script, 'analysis', 'backfill', ...(force ? ['force'] : []), `shard=${i}/${jobs}`]
            spawn(process.execPath, [...process.execArgv, ...args], { stdio: 'inherit' }).on('exit', resolve)
          }),
      ),
    )
    this.logger.log(`All ${jobs} shards done, exit codes: ${results.join(' ')}`)
  }

  /**
   * Analyze finished, non-DNF submissions with comments that lack a current-version analysis, keeping stored optimal
   * solutions that still apply. `force` analyzes all of them from scratch.
   */
  private async backfill(force: boolean, shard?: string) {
    const [index, count] = shard ? shard.split('/').map(Number) : [0, 1]
    const tag = shard ? `[${shard}] ` : ''
    let lastId = 0
    let processed = 0
    let stored = 0
    const t0 = Date.now()
    for (;;) {
      const rows: { id: number }[] = await this.submissionsRepository.query(
        `SELECT s.id FROM submissions s
         LEFT JOIN submission_analyses a ON a.submission_id = s.id
         WHERE s.id > ? AND s.phase = 0 AND s.moves < ? AND s.comment <> '' AND s.solution <> ''
           AND (? OR a.submission_id IS NULL OR a.parser_version < ?) AND s.id % ? = ?
         ORDER BY s.id LIMIT ?`,
        [lastId, DNF, force, ANALYSIS_VERSION, count, index, BATCH_SIZE],
      )
      if (!rows.length) break
      lastId = rows[rows.length - 1].id
      for (const { id } of rows) {
        try {
          if (await this.analysisService.analyze(id, { ...REANALYZE_OPTIONS, reuse: !force })) stored++
        } catch (e) {
          this.logger.error(`#${id}: ${e}`)
        }
        processed++
      }
      this.logger.log(
        `${tag}Processed ${processed}, stored ${stored}, last id ${lastId}, ${Math.round((Date.now() - t0) / 1000)}s`,
      )
    }
    this.logger.log(`${tag}Done. Processed ${processed}, stored ${stored}`)
  }
}
