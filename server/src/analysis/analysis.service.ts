import {
  analyzeSkeleton,
  DNF,
  drCoordinate,
  frameMoves,
  getDRCosetInfo,
  groupSliceEquivalent,
  type SkeletonAnalysis,
  skeletonCube,
  type SkeletonFrame,
  SkeletonStage,
  skeletonStateMoves,
  sliceEquivalenceKey,
  unframeMoves,
} from '@333fm/utils'
import { InjectQueue } from '@nestjs/bull'
import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Queue } from 'bull'
import { IPaginationOptions, paginate, Pagination } from 'nestjs-typeorm-paginate'
import { In, Repository } from 'typeorm'

import { AnalysisReports } from '@/entities/analysis-reports.entity'
import { CompetitionStatus, CompetitionSubType, CompetitionType } from '@/entities/competitions.entity'
import { DRTriggers } from '@/entities/dr-triggers.entity'
import { SubmissionAnalyses } from '@/entities/submission-analyses.entity'
import { SubmissionPhase, Submissions } from '@/entities/submissions.entity'
import { Users } from '@/entities/users.entity'
import { solveDRFinish, solveDRFinishAll } from '@/utils/dr-finish'
import { solveEODR } from '@/utils/eo-dr'
import { allCancellingFinishes, solveCancellingFinish, solveFreeFinish } from '@/utils/free-finish'

/** Bump when the parser or the stored fields change, so the backfill re-analyzes old rows. */
export const ANALYSIS_VERSION = 19

/** Stored optimal finishes per step, one per slice-equivalence class. */
const MAX_FINISH_CLASSES = 30

const SKIPPED_OUTCOMES = ['no-moves', 'no-stage']
const TRIGGER_KEY_LENGTH = 64
const STATS_EXCLUDED_TYPES = [CompetitionType.FMC_CHAIN, CompetitionType.ENDLESS]
const STATS_EXCLUDED_SUB_TYPES = [
  CompetitionSubType.EO_PRACTICE,
  CompetitionSubType.DR_PRACTICE,
  CompetitionSubType.HTR_PRACTICE,
  CompetitionSubType.JZP_PRACTICE,
]

export interface AnalysisJob {
  submissionId: number
}

export interface AnalyzeOptions {
  /** Time limit of the optimal DR finish search, in ms. */
  drFinishTimeLimit?: number
}

@Injectable()
export class AnalysisService {
  private readonly logger = new Logger(AnalysisService.name)
  private statsCache: { value: unknown; expires: number } | null = null

  constructor(
    @InjectRepository(SubmissionAnalyses)
    private readonly analysesRepository: Repository<SubmissionAnalyses>,
    @InjectRepository(Submissions)
    private readonly submissionsRepository: Repository<Submissions>,
    @InjectRepository(DRTriggers)
    private readonly drTriggersRepository: Repository<DRTriggers>,
    @InjectRepository(AnalysisReports)
    private readonly reportsRepository: Repository<AnalysisReports>,
    @InjectQueue('analysis')
    private readonly queue: Queue<AnalysisJob>,
  ) { }

  async enqueue(submissionId: number) {
    try {
      await this.queue.add(
        { submissionId },
        { jobId: `submission-${submissionId}`, delay: 3000, attempts: 2, removeOnComplete: true, removeOnFail: 100 },
      )
    } catch (e) {
      this.logger.error(e)
    }
  }

  /** Analyze a submission and store the result; removes the analysis when nothing is recognized. */
  async analyze(submissionId: number, options: AnalyzeOptions = {}): Promise<SubmissionAnalyses | null> {
    const submission = await this.submissionsRepository.findOne({
      where: { id: submissionId },
      relations: { scramble: true },
    })
    const entity = submission ? await this.compute(submission, options) : null
    if (!entity) {
      await this.analysesRepository.delete({ submissionId })
      return null
    }
    return this.analysesRepository.save(entity)
  }

  private async compute(submission: Submissions, options: AnalyzeOptions): Promise<SubmissionAnalyses | null> {
    const { scramble } = submission.scramble ?? {}
    if (
      !scramble ||
      submission.phase !== SubmissionPhase.FINISHED ||
      submission.moves >= DNF ||
      !submission.solution ||
      !submission.comment?.trim()
    )
      return null
    const a = analyzeSkeleton(scramble, submission.comment, submission.solution)
    if (!a || SKIPPED_OUTCOMES.includes(a.outcome)) return null
    const eoSwitch = a.switches.find(s => s.stage === 'eo')
    const rzpSwitch = a.switches.find(s => s.stage === 'rzp')

    const entity = this.analysesRepository.create({
      submissionId: submission.id,
      parserVersion: ANALYSIS_VERSION,
      outcome: a.outcome,
      inverted: a.inverted,
      repaired: a.repaired,
      niss: a.niss,
      eoNiss: a.steps.some(s => s.kind === 'eo' && s.normal.length > 0 && s.inverse.length > 0),
      eoAxis: a.eoAxis,
      drAxis: a.drAxis,
      eoMoves: a.eoMoves,
      drMoves: a.drMoves,
      htrMoves: a.htrMoves,
      finalMoves: submission.moves > 0 && submission.moves < 10000 ? Math.round(submission.moves / 100) : null,
      drCorners: a.drCorners,
      drEdges: a.drEdges,
      drQt: a.drQt,
      htrSubset: a.htrSubset,
      htrGroup: a.htrGroup,
      rzp: a.drm?.drm ?? null,
      arm: a.drm?.arm ?? null,
      drEoAxis: a.drm?.eoAxis ?? null,
      switchStage: eoSwitch && rzpSwitch ? 'both' : ((eoSwitch ?? rzpSwitch)?.stage ?? null),
      eoSwitchDrm: eoSwitch?.drm ?? null,
      eoSwitchArm: eoSwitch?.arm ?? null,
      rzpSwitchDrm: rzpSwitch?.drm ?? null,
      rzpSwitchArm: rzpSwitch?.arm ?? null,
      drCaseId: null,
      // A trigger longer than the column is a whole DR step rather than a searchable trigger.
      triggerKey: a.trigger && a.trigger.key.length <= TRIGGER_KEY_LENGTH ? a.trigger.key : null,
      trigger: a.trigger
        ? { moves: a.trigger.moves, setup: a.trigger.setup, rzp: a.trigger.rzp, side: a.trigger.side }
        : null,
      triggerLength: a.trigger?.length ?? null,
      drStepMoves: a.trigger ? a.trigger.length + (a.trigger.setup ? a.trigger.setup.split(' ').length : 0) : null,
      optimalDr: null,
      optimalEoDr: null,
      optimalHtr: null,
      optimalHtrNiss: null,
      optimalHtrFinish: null,
      optimalDrFinish: null,
      optimalDrFinishFree: null,
      optimalSolutions: null,
      replacements: a.replacements.length ? a.replacements : null,
      steps: a.steps.map(s => ({
        kind: s.kind,
        normal: s.normal.join(' '),
        inverse: s.inverse.join(' '),
        moves: s.moves,
        total: s.total,
        label: s.label,
        ...(s.detail ? { detail: s.detail } : {}),
        ...(s.cancelled ? { cancelled: s.cancelled } : {}),
        ...(s.kind === 'finish' && s.stage !== SkeletonStage.SOLVED ? { unsolved: true } : {}),
      })),
    })
    if (a.drAxis) await this.addOptimals(entity, scramble, a, { drAxis: a.drAxis, eoAxis: a.eoAxis }, options)
    return entity
  }

  private async addOptimals(
    entity: SubmissionAnalyses,
    scramble: string,
    a: SkeletonAnalysis,
    frame: SkeletonFrame,
    options: AnalyzeOptions,
  ) {
    const solutions: NonNullable<SubmissionAnalyses['optimalSolutions']> = {}
    const { checkpoints } = a

    if (checkpoints.drStart !== undefined && a.trigger && a.triggerDrm) {
      const cube = skeletonCube(
        scramble,
        checkpoints.drStart,
        { drAxis: frame.drAxis, eoAxis: a.triggerDrm.eoAxis },
        a.triggerDrm.side,
      )
      if (cube) {
        const row = await this.drTriggersRepository.findOne({
          where: { coord: drCoordinate(cube) },
          select: { id: true, optimalMoves: true },
        })
        if (row) {
          entity.drCaseId = row.id
          entity.optimalDr = row.optimalMoves < 1000 ? Math.round(row.optimalMoves / 100) : null
        }
      }
    }

    if (checkpoints.eo !== undefined && a.eoAxis && a.eoAxis !== frame.drAxis) {
      const eoFrame = { drAxis: frame.drAxis, eoAxis: a.eoAxis }
      const cube = skeletonCube(scramble, checkpoints.eo, eoFrame)
      const solution = cube && solveEODR(cube)
      if (solution) {
        entity.optimalEoDr = solution.length
        const normal = unframeMoves(solution.normal, eoFrame).join(' ')
        const inverse = unframeMoves(solution.inverse, eoFrame).join(' ')
        solutions.dr = [normal, inverse && `(${inverse})`].filter(Boolean).join(' ')
      }
    }

    if (checkpoints.dr !== undefined && a.outcome !== 'dr-merged') {
      const state = skeletonStateMoves(scramble, checkpoints.dr)
      const info = state ? getDRCosetInfo(state.join(' ')) : null
      if (info) {
        entity.optimalHtr = info.solution.length
        entity.optimalHtrNiss = info.niss.length
        solutions.htr = info.solution.join(' ')
        solutions.htrNiss = [
          info.niss.normal.join(' '),
          info.niss.inverse.length ? `(${info.niss.inverse.join(' ')})` : '',
        ]
          .filter(Boolean)
          .join(' ')
      }
    }

    const drFrame = { drAxis: frame.drAxis, eoAxis: null }
    const finish = (skeleton: string, halfTurnsOnly: boolean, timeLimit: number) => {
      const accept = (axis: string, merge: number[]) =>
        merge.every(p => p % 2 === 0) || (!halfTurnsOnly && axis === frame.drAxis)
      const solution = solveCancellingFinish(
        skeleton,
        21,
        (variant, maxDepth) => {
          const cube = skeletonCube(scramble, variant, drFrame)
          const found = cube && solveDRFinish(cube, { halfTurnsOnly, timeLimit, maxDepth })
          return found ? unframeMoves(found.moves, drFrame) : null
        },
        accept,
      )
      if (!solution) return null
      const all = allCancellingFinishes(
        skeleton,
        solution.length,
        (variant, depth) => {
          const cube = skeletonCube(scramble, variant, drFrame)
          const found = cube && solveDRFinishAll(cube, depth, { halfTurnsOnly, deadline: Date.now() + timeLimit })
          return found && found.map(f => unframeMoves(f, drFrame))
        },
        accept,
      )
      const classes = all && groupSliceEquivalent(all.map(f => frameMoves(f, drFrame)))
      const written = sliceEquivalenceKey(frameMoves(solution.moves, drFrame))
      const others = (classes ?? [])
        .filter(g => sliceEquivalenceKey(g[0]) !== written)
        .map(g => unframeMoves(g[0], drFrame).join(' '))
      return {
        length: solution.length,
        moves: solution.moves.join(' '),
        all: classes ? [solution.moves.join(' '), ...others].slice(0, MAX_FINISH_CLASSES) : undefined,
        classes: classes ? others.length + 1 : undefined,
      }
    }
    if (checkpoints.htr !== undefined) {
      const solution = finish(checkpoints.htr, true, 2000)
      if (solution) {
        entity.optimalHtrFinish = solution.length
        solutions.htrFinish = solution.moves
        if (solution.classes && solution.classes > 1) {
          solutions.htrFinishAll = solution.all
          solutions.htrFinishClasses = solution.classes
        }
      }
    }
    if (checkpoints.dr !== undefined) {
      const solution = finish(checkpoints.dr, false, options.drFinishTimeLimit ?? 1000)
      if (solution) {
        entity.optimalDrFinish = solution.length
        solutions.drFinish = solution.moves
        if (solution.classes && solution.classes > 1) {
          solutions.drFinishAll = solution.all
          solutions.drFinishClasses = solution.classes
        }
        const free = solveFreeFinish(scramble, checkpoints.dr, solution.length)
        if (free) {
          entity.optimalDrFinishFree = free.length
          solutions.drFinishFree = free.moves.join(' ')
        }
      }
    }
    entity.optimalSolutions = Object.keys(solutions).length ? solutions : null
  }

  /** Aggregates over analyses of public solutions (ended competitions and practice). */
  async getStats() {
    if (this.statsCache && this.statsCache.expires > Date.now()) return this.statsCache.value
    const from = `FROM submission_analyses a
      JOIN submissions s ON s.id = a.submission_id
      JOIN competitions c ON c.id = s.competition_id
      WHERE c.type NOT IN (?) AND c.sub_type NOT IN (?) AND (c.status = ? OR c.type = ?)`
    const params = [
      STATS_EXCLUDED_TYPES,
      STATS_EXCLUDED_SUB_TYPES,
      CompetitionStatus.ENDED,
      CompetitionType.PERSONAL_PRACTICE,
    ]
    const query = async (sql: string) => {
      const rows: Record<string, string | number | null>[] = await this.analysesRepository.query(sql, params)
      return rows.map(row =>
        Object.fromEntries(
          Object.entries(row).map(([k, v]) => [
            k,
            typeof v === 'string' && k !== 'value' && k !== 'arm' && v !== '' && !Number.isNaN(Number(v))
              ? Number(v)
              : v,
          ]),
        ),
      )
    }
    const htrStep = 'a.htr_moves - a.dr_moves'
    const htrOptimal = 'LEAST(a.optimal_htr, COALESCE(a.optimal_htr_niss, a.optimal_htr))'
    const afterDR = 'a.final_moves - a.dr_moves'
    const afterDROptimal = 'COALESCE(a.optimal_dr_finish_free, a.optimal_dr_finish)'
    const [[summary], outcome, subset, trigger, rzp] = await Promise.all([
      query(`SELECT COUNT(*) total,
          AVG(a.eo_moves) eo, AVG(a.dr_moves) dr, AVG(a.htr_moves) htr,
          AVG(CASE WHEN a.outcome IN ('full', 'skeleton') THEN a.final_moves END) final,
          SUM(a.optimal_dr IS NOT NULL) drKnown, SUM(a.dr_step_moves <= a.optimal_dr) drOptimal,
          SUM(a.optimal_htr IS NOT NULL AND a.htr_moves IS NOT NULL) htrKnown, SUM(${htrStep} <= ${htrOptimal}) htrOptimal,
          SUM(a.optimal_htr_finish IS NOT NULL AND a.outcome = 'full') finishKnown,
          SUM(a.outcome = 'full' AND a.final_moves - a.htr_moves <= a.optimal_htr_finish) finishOptimal,
          SUM(a.optimal_dr_finish IS NOT NULL AND a.final_moves IS NOT NULL) afterDrKnown,
          AVG(${afterDR} - ${afterDROptimal}) afterDrGap,
          SUM(a.eo_switch_drm IS NOT NULL) switchEo, SUM(a.rzp_switch_drm IS NOT NULL) switchRzp
        ${from}`),
      query(`SELECT a.outcome value, COUNT(*) count ${from} GROUP BY a.outcome ORDER BY count DESC`),
      query(`SELECT a.htr_subset value, COUNT(*) count,
          AVG(${htrStep}) htr, AVG(${htrOptimal}) htrOptimal,
          AVG(${afterDR}) afterDr, AVG(${afterDROptimal}) afterDrOptimal
        ${from} AND a.htr_subset IS NOT NULL GROUP BY a.htr_subset ORDER BY count DESC`),
      query(`SELECT a.trigger_key value, COUNT(*) count, AVG(a.dr_step_moves) drStep, AVG(a.optimal_dr) drOptimal,
          AVG(a.final_moves) final
        ${from} AND a.trigger_key IS NOT NULL GROUP BY a.trigger_key ORDER BY count DESC LIMIT 40`),
      query(`SELECT a.rzp value, a.arm arm, COUNT(*) count, AVG(a.dr_step_moves) drStep, AVG(a.optimal_dr) drOptimal
        ${from} AND a.rzp IS NOT NULL GROUP BY a.rzp, a.arm ORDER BY count DESC LIMIT 40`),
    ])
    const value = { summary, outcome, subset, trigger, rzp }
    this.statsCache = { value, expires: Date.now() + 10 * 60 * 1000 }
    return value
  }

  /** Analyses of the given submissions whose comments the user may see. */
  async getAnalyses(ids: number[], user?: Users): Promise<SubmissionAnalyses[]> {
    if (!ids.length) return []
    const rows = await this.analysesRepository
      .createQueryBuilder('a')
      .innerJoinAndSelect('a.submission', 's')
      .innerJoinAndSelect('s.competition', 'c')
      .where('a.submission_id IN (:...ids)', { ids })
      .getMany()
    const hidden = rows.filter(
      r =>
        !r.submission.competition.hasEnded &&
        r.submission.competition.type !== CompetitionType.PERSONAL_PRACTICE &&
        r.submission.userId !== user?.id,
    )
    let ownScrambles = new Set<number>()
    if (hidden.length && user) {
      const own = await this.submissionsRepository.find({
        where: { userId: user.id, scrambleId: In(hidden.map(r => r.submission.scrambleId)) },
        select: { id: true, scrambleId: true },
      })
      ownScrambles = new Set(own.map(s => s.scrambleId))
    }
    const hiddenIds = new Set(hidden.filter(r => !ownScrambles.has(r.submission.scrambleId)).map(r => r.submissionId))
    const visible = rows.filter(r => !hiddenIds.has(r.submissionId))
    visible.forEach(r => delete r.submission)
    return visible
  }

  /** Report the analysis of a submission the user can see as inaccurate; reporting again updates the note. */
  async report(submissionId: number, user: Users, note = '') {
    const [analysis] = await this.getAnalyses([submissionId], user)
    if (!analysis) throw new NotFoundException()
    const report =
      (await this.reportsRepository.findOneBy({ submissionId, userId: user.id })) ??
      this.reportsRepository.create({ submissionId, userId: user.id })
    report.parserVersion = analysis.parserVersion
    report.note = note.trim()
    await this.reportsRepository.save(report)
  }

  async getReports(options: IPaginationOptions) {
    const result = await paginate(this.reportsRepository, options, {
      order: { createdAt: 'DESC' },
      relations: { user: true, submission: { competition: true, scramble: true } },
    })
    const ids = [...new Set(result.items.map(r => r.submissionId))]
    const analyses = ids.length ? await this.analysesRepository.findBy({ submissionId: In(ids) }) : []
    const byId = new Map(analyses.map(a => [a.submissionId, a]))
    return new Pagination(
      result.items.map(r => ({ ...r, analysis: byId.get(r.submissionId) ?? null })),
      result.meta,
    )
  }
}
