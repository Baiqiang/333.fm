import {
  analyzeSkeleton,
  DNF,
  DNS,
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
import { Notifications, NotificationType } from '@/entities/notifications.entity'
import { SubmissionAnalyses } from '@/entities/submission-analyses.entity'
import { SubmissionPhase, Submissions } from '@/entities/submissions.entity'
import { Users } from '@/entities/users.entity'
import { solveDRFinish, solveDRFinishAll } from '@/utils/dr-finish'
import { solveEODR } from '@/utils/eo-dr'
import { allCancellingFinishes, solveCancellingFinish, solveFreeFinish } from '@/utils/free-finish'
import { improveSolution } from '@/utils/solution-improvement'

/** Bump when the parser or the stored fields change, so the backfill re-analyzes old rows. */
export const ANALYSIS_VERSION = 30
/**
 * `ANALYSIS_VERSION` at the last change of the optimal solutions (solvers, checkpoints) and of the improvements.
 * They take nearly all the time of an analysis, so the backfill keeps those stored since then when their input is
 * the same. Set to the new version when changing how they are computed.
 */
const OPTIMALS_VERSION = 28
const IMPROVEMENT_VERSION = 30

/** Stored optimal finishes per step, one per slice-equivalence class. */
const MAX_FINISH_CLASSES = 30

/** The user notified of new analysis reports. */
const REPORT_NOTIFY_USER_ID = 1

const SKIPPED_OUTCOMES = ['no-moves', 'no-stage']
const TRIGGER_KEY_LENGTH = 64
const STATS_EXCLUDED_TYPES = [CompetitionType.FMC_CHAIN, CompetitionType.ENDLESS, CompetitionType.FUN_CHALLENGE]
/** Competitions without an end where a shorter solution can't be submitted again, or doesn't matter. */
const SINGLE_SUBMISSION_TYPES = [CompetitionType.PERSONAL_PRACTICE, CompetitionType.ENDLESS]
const STATS_EXCLUDED_SUB_TYPES = [
  CompetitionSubType.EO_PRACTICE,
  CompetitionSubType.DR_PRACTICE,
  CompetitionSubType.HTR_PRACTICE,
  CompetitionSubType.JZP_PRACTICE,
]

/**
 * Users whose mean over all public solutions is above this join neither the radar pool nor the comparison
 * list, to leave out beginners. Their solutions are not cut one by one, which would keep only their best ones.
 */
export const RADAR_MAX_MOVES = 28
/** Analyzed solutions (and samples per axis) a user needs to join the pool the radar ranks against. */
export const RADAR_MIN_COUNT = 50
/** Analyzed solutions (and samples per axis) a user needs to be scored against the pool. */
export const RADAR_SHOW_COUNT = 20
/** `drGap` and `afterDrGap` are the moves above the optimal DR from the EO and the optimal finish from the DR. */
const RADAR_AXES = ['mean', 'stdev', 'drGap', 'afterDrGap', 'niss', 'trigger'] as const
/** Axes where a higher value ranks better; the others are move counts. */
const RADAR_HIGHER_BETTER: RadarAxis[] = ['niss', 'trigger']

export type RadarAxis = (typeof RADAR_AXES)[number]

export interface RadarUser {
  id: number
  name: string
  wcaId: string
  count: number
  /** Mean over all public solutions, analyzed or not. */
  overallMean: number | null
  values: Record<RadarAxis, number | null>
  /** Solutions each value is averaged over. */
  samples: Record<RadarAxis, number>
  /** Share of the triggers taken by the most used one. */
  triggerTopShare: number | null
  /** Percentile among the pool, 100 for the best. Null without enough samples. */
  scores?: Record<RadarAxis, number | null>
}

export interface AnalysisJob {
  submissionId: number
}

export interface AnalyzeOptions {
  /** Time limit of the optimal DR finish search, in ms. */
  drFinishTimeLimit?: number
  /** Keep the stored optimal solutions and improvement when nothing they depend on changed. */
  reuse?: boolean
}

const OPTIMAL_COLUMNS = [
  'drCaseId',
  'optimalDr',
  'optimalEoDr',
  'optimalHtr',
  'optimalHtrNiss',
  'optimalHtrFinish',
  'optimalDrFinish',
  'optimalDrFinishFree',
  'optimalSolutions',
] as const

/** What the optimal solutions depend on, besides the scramble. */
function optimalsInput(a: SubmissionAnalyses): string {
  const { outcome, eoAxis, drAxis, drEoAxis, trigger, steps } = a
  return JSON.stringify([
    [outcome, eoAxis, drAxis, drEoAxis],
    trigger && [trigger.moves, trigger.setup, trigger.rzp ?? '', trigger.side],
    steps.map(s => [s.kind, s.normal, s.inverse]),
  ])
}

/** Options of the backfill and manual re-analysis, which can afford a longer search than the queue. */
export const REANALYZE_OPTIONS: AnalyzeOptions = { drFinishTimeLimit: 5000 }

@Injectable()
export class AnalysisService {
  private readonly logger = new Logger(AnalysisService.name)
  private statsCache: { value: unknown; expires: number } | null = null
  private radarCache: { value: RadarUser[]; expires: number } | null = null

  constructor(
    @InjectRepository(SubmissionAnalyses)
    private readonly analysesRepository: Repository<SubmissionAnalyses>,
    @InjectRepository(Submissions)
    private readonly submissionsRepository: Repository<Submissions>,
    @InjectRepository(DRTriggers)
    private readonly drTriggersRepository: Repository<DRTriggers>,
    @InjectRepository(AnalysisReports)
    private readonly reportsRepository: Repository<AnalysisReports>,
    @InjectRepository(Notifications)
    private readonly notificationsRepository: Repository<Notifications>,
    @InjectQueue('analysis')
    private readonly queue: Queue<AnalysisJob>,
  ) {}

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
    const stored = submission && options.reuse ? await this.reusable(submission) : null
    const entity = submission ? await this.compute(submission, options, stored) : null
    if (!entity) {
      await this.analysesRepository.delete({ submissionId })
      return null
    }
    return this.analysesRepository.save(entity)
  }

  /** The stored analysis, unless the submission or its scramble was edited since. */
  private async reusable(submission: Submissions): Promise<SubmissionAnalyses | null> {
    const stored = await this.analysesRepository.findOneBy({ submissionId: submission.id })
    const edited = [submission.updatedAt, submission.scramble?.updatedAt].some(d => !d || d > stored?.updatedAt)
    return stored && !edited ? stored : null
  }

  private async compute(
    submission: Submissions,
    options: AnalyzeOptions,
    stored: SubmissionAnalyses | null = null,
  ): Promise<SubmissionAnalyses | null> {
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
      improvement:
        stored?.parserVersion >= IMPROVEMENT_VERSION
          ? stored.improvement
          : improveSolution(scramble, submission.solution),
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
        ...(s.inserts ? { inserts: s.inserts } : {}),
      })),
    })
    if (!a.drAxis) return entity
    // A missing DR finish may have run out of time.
    if (
      stored?.parserVersion >= OPTIMALS_VERSION &&
      stored.optimalDrFinish !== null &&
      optimalsInput(stored) === optimalsInput(entity)
    )
      Object.assign(entity, Object.fromEntries(OPTIMAL_COLUMNS.map(c => [c, stored[c]])))
    else await this.addOptimals(entity, scramble, a, { drAxis: a.drAxis, eoAxis: a.eoAxis }, options)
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
    const query = async (sql: string, extra: unknown[] = []) => {
      const rows: Record<string, string | number | null>[] = await this.analysesRepository.query(sql, [
        ...params,
        ...extra,
      ])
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
    const histogram = async (column: string, where = `${column} IS NOT NULL`, extra: unknown[] = []) =>
      (
        await query(`SELECT ${column} value, COUNT(*) count ${from} AND ${where} GROUP BY value ORDER BY value`, extra)
      ).map(row => ({ value: Number(row.value), count: Number(row.count) }))
    const [[summary], outcome, subset, trigger, rzp, eo, dr, htr, moves, qt] = await Promise.all([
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
      histogram('a.eo_moves'),
      histogram('a.dr_moves'),
      histogram('a.htr_moves'),
      histogram('FLOOR(s.moves / 100)', 's.moves > 0 AND s.moves < ?', [DNF]),
      histogram('a.dr_qt'),
    ])
    const value = { summary, outcome, subset, trigger, rzp, distribution: { eo, dr, htr, moves, qt } }
    this.statsCache = { value, expires: Date.now() + 10 * 60 * 1000 }
    return value
  }

  /** Per-user step averages of public DR solutions, for the profile radar. */
  private async radarUsers(): Promise<RadarUser[]> {
    if (this.radarCache && this.radarCache.expires > Date.now()) return this.radarCache.value
    const joins = `FROM submission_analyses a
      JOIN submissions s ON s.id = a.submission_id
      JOIN competitions c ON c.id = s.competition_id
      JOIN users u ON u.id = s.user_id`
    const where = `WHERE c.type NOT IN (?) AND c.sub_type NOT IN (?) AND (c.status = ? OR c.type = ?)
        AND s.moves > 0 AND s.moves < ? AND a.dr_moves IS NOT NULL`
    const from = `${joins} ${where}`
    // DR moves as written, before cancelling with the EO: the optimal from the EO state cannot cancel either.
    const rawDr = `LEFT JOIN (
        SELECT a2.submission_id id, SUM(j.moves) moves
        FROM submission_analyses a2,
          JSON_TABLE(a2.steps, '$[*]' COLUMNS (kind VARCHAR(8) PATH '$.kind', moves INT PATH '$.moves')) j
        WHERE j.kind IN ('rzp', 'drx', 'dr') GROUP BY a2.submission_id
      ) r ON r.id = a.submission_id`
    // A DR written together with HTR has no DR move count of its own.
    const drGap = `CASE WHEN a.outcome <> 'dr-merged' THEN r.moves - a.optimal_eo_dr END`
    const afterDrGap = `CASE WHEN a.outcome <> 'dr-merged'
      THEN a.final_moves - a.dr_moves - COALESCE(a.optimal_dr_finish_free, a.optimal_dr_finish) END`
    const params = [
      STATS_EXCLUDED_TYPES,
      STATS_EXCLUDED_SUB_TYPES,
      CompetitionStatus.ENDED,
      CompetitionType.PERSONAL_PRACTICE,
      DNF,
    ]
    const [rows, triggerRows, totalRows]: Record<string, string | number | null>[][] = await Promise.all([
      this.analysesRepository.query(
        `SELECT s.user_id id, u.name name, u.wca_id wcaId, COUNT(*) count, AVG(s.moves) / 100 mean,
            STDDEV_POP(s.moves) / 100 stdev, AVG(${drGap}) drGap, AVG(${afterDrGap}) afterDrGap,
            AVG(a.eo_niss OR a.switch_stage IS NOT NULL) niss,
            COUNT(${drGap}) drGapCount, COUNT(${afterDrGap}) afterDrGapCount,
            COUNT(a.trigger_key) triggerCount
          ${joins} ${rawDr} ${where} GROUP BY s.user_id`,
        params,
      ),
      this.analysesRepository.query(
        `SELECT id, COUNT(*) kinds, MAX(n) / SUM(n) topShare
          FROM (SELECT s.user_id id, COUNT(*) n ${from} AND a.trigger_key IS NOT NULL
            GROUP BY s.user_id, a.trigger_key) t
          GROUP BY id`,
        params,
      ),
      // All public submissions, analyzed or not.
      this.analysesRepository.query(
        `SELECT s.user_id id, AVG(CASE WHEN s.moves < ? THEN s.moves END) / 100 mean
          FROM submissions s
          JOIN competitions c ON c.id = s.competition_id
          WHERE c.type NOT IN (?) AND c.sub_type NOT IN (?) AND (c.status = ? OR c.type = ?)
            AND s.moves > 0 AND s.moves <> ?
          GROUP BY s.user_id`,
        [DNF, ...params.slice(0, 4), DNS],
      ),
    ])
    const num = (v: string | number | null | undefined) => (v === null || v === undefined ? null : Number(v))
    const triggers = new Map(
      triggerRows.map(r => [Number(r.id), { kinds: Number(r.kinds), topShare: num(r.topShare) }]),
    )
    const totals = new Map(totalRows.map(r => [Number(r.id), num(r.mean)]))
    const value = rows.map(r => ({
      id: Number(r.id),
      name: String(r.name),
      wcaId: String(r.wcaId ?? ''),
      count: Number(r.count),
      overallMean: totals.get(Number(r.id)) ?? null,
      values: {
        mean: num(r.mean),
        stdev: num(r.stdev),
        drGap: num(r.drGap),
        afterDrGap: num(r.afterDrGap),
        niss: num(r.niss),
        trigger: triggers.get(Number(r.id))?.kinds ?? 0,
      },
      samples: {
        mean: Number(r.count),
        stdev: Number(r.count),
        drGap: Number(r.drGapCount),
        afterDrGap: Number(r.afterDrGapCount),
        niss: Number(r.count),
        trigger: Number(r.triggerCount),
      },
      triggerTopShare: triggers.get(Number(r.id))?.topShare ?? null,
    }))
    this.radarCache = { value, expires: Date.now() + 10 * 60 * 1000 }
    return value
  }

  /**
   * Radar of the users with at least `RADAR_SHOW_COUNT` solutions and a mean within `maxMoves`, and the given
   * user. Each axis scores the percentile among the pool: those of them with at least `RADAR_MIN_COUNT`
   * solutions and samples on that axis.
   */
  async getRadar(maxMoves: number, userId?: number) {
    const all = await this.radarUsers()
    const eligible = (u: RadarUser) => u.overallMean !== null && u.overallMean <= maxMoves
    const inPool = (u: RadarUser, axis: RadarAxis) =>
      eligible(u) && u.count >= RADAR_MIN_COUNT && u.samples[axis] >= RADAR_MIN_COUNT && u.values[axis] !== null
    const user = all.find(u => u.id === userId)
    const shown = all.filter(u => u.count >= RADAR_SHOW_COUNT && eligible(u))
    const users = user && !shown.includes(user) ? [...shown, user] : shown
    const ranked = Object.fromEntries(
      RADAR_AXES.map(axis => {
        const sign = RADAR_HIGHER_BETTER.includes(axis) ? 1 : -1
        const values = all.filter(u => inPool(u, axis)).map(u => sign * u.values[axis]!)
        return [axis, { sign, values }]
      }),
    ) as Record<RadarAxis, { sign: number; values: number[] }>
    const scored = users.map(u => ({
      ...u,
      scores: Object.fromEntries(
        RADAR_AXES.map(axis => {
          const { sign, values } = ranked[axis]
          const v = u.values[axis]
          if (v === null || u.count < RADAR_SHOW_COUNT || u.samples[axis] < RADAR_SHOW_COUNT || values.length < 2)
            return [axis, null]
          const self = inPool(u, axis) ? 1 : 0
          const worse = values.filter(x => x < sign * v).length
          const ties = values.filter(x => x === sign * v).length - self
          return [axis, Math.round(((worse + ties / 2) / (values.length - self)) * 100)]
        }),
      ) as Record<RadarAxis, number | null>,
    }))
    return { maxMoves, minCount: RADAR_MIN_COUNT, showCount: RADAR_SHOW_COUNT, users: scored }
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
    visible.forEach(r => {
      const { competition } = r.submission
      // A better solution can still be submitted while the competition runs (unlimited mode).
      if (!competition.hasEnded && !SINGLE_SUBMISSION_TYPES.includes(competition.type)) r.improvement = null
      delete r.submission
    })
    return visible
  }

  /** Report the analysis of a submission the user can see as inaccurate; reporting again updates the note and reopens it. */
  async report(submissionId: number, user: Users, note = '') {
    const [analysis] = await this.getAnalyses([submissionId], user)
    if (!analysis) throw new NotFoundException()
    const report =
      (await this.reportsRepository.findOneBy({ submissionId, userId: user.id })) ??
      this.reportsRepository.create({ submissionId, userId: user.id })
    report.parserVersion = analysis.parserVersion
    report.note = note.trim()
    report.resolved = false
    await this.reportsRepository.save(report)
    await this.createReportNotification(user, submissionId)
  }

  private async createReportNotification(sourceUser: Users, submissionId: number) {
    if (sourceUser.id === REPORT_NOTIFY_USER_ID) return

    const notification = new Notifications()
    notification.type = NotificationType.ANALYSIS_REPORT
    notification.userId = REPORT_NOTIFY_USER_ID
    notification.sourceUserId = sourceUser.id
    notification.submissionId = submissionId
    await this.notificationsRepository.save(notification)
  }

  async resolveReport(id: number, resolved: boolean) {
    const report = await this.reportsRepository.findOneBy({ id })
    if (!report) throw new NotFoundException()
    report.resolved = resolved
    await this.reportsRepository.save(report)
    return { resolved }
  }

  async getReports(options: IPaginationOptions, resolved?: boolean) {
    const result = await paginate(this.reportsRepository, options, {
      where: { resolved },
      order: { resolved: 'ASC', createdAt: 'DESC' },
      relations: { user: true, submission: { competition: { user: true }, scramble: true, user: true } },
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
