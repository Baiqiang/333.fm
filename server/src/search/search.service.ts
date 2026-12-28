import {
  type AnalysisFilters,
  type CountFilter,
  extractAnalysisFilters,
  FACET_FILTER_KEYS,
  hasAnalysisFilters,
  type NullableFacet,
  type NumericFilter,
  parseSearchQuery,
  removeQueryFilters,
  type SearchFacet,
  type SearchTerm,
} from '@333fm/utils'
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import dayjs from 'dayjs'
import { Algorithm } from 'insertionfinder'
import { paginate } from 'nestjs-typeorm-paginate'
import { Brackets, Repository, SelectQueryBuilder } from 'typeorm'

import { Competitions, CompetitionStatus, CompetitionSubType, CompetitionType } from '@/entities/competitions.entity'
import { DNF } from '@/entities/results.entity'
import { Scrambles } from '@/entities/scrambles.entity'
import { SubmissionAnalyses } from '@/entities/submission-analyses.entity'
import { Submissions } from '@/entities/submissions.entity'
import { Users } from '@/entities/users.entity'
import { formatAlgorithm, replaceQuote, rotationString } from '@/utils'

import {
  SearchCompetitionsDto,
  SearchDto,
  SearchScramblesDto,
  SearchSubmissionFacetsDto,
  SearchSubmissionsDto,
} from './search.dto'

const excludedTypes = [CompetitionType.FMC_CHAIN, CompetitionType.ENDLESS]
/** Fun challenges count moves in other metrics, so they stay out of the analysis facets. */
const facetExcludedTypes = [...excludedTypes, CompetitionType.FUN_CHALLENGE]
const excludedSubTypes = [
  CompetitionSubType.EO_PRACTICE,
  CompetitionSubType.DR_PRACTICE,
  CompetitionSubType.HTR_PRACTICE,
  CompetitionSubType.JZP_PRACTICE,
]

const FACET_COLUMNS: Record<NullableFacet | 'outcome', string> = {
  outcome: 'outcome',
  rzp: 'rzp',
  arm: 'arm',
  subset: 'htr_subset',
  trigger: 'trigger_key',
}

/** Bad edges in the 2c/0c form shown with the subset: xc ye = (8-x)c (8-y)e. */
const CANONICAL_DR_EDGES = `(CASE WHEN a.dr_corners LIKE '6c%' OR a.dr_corners LIKE '8c%' THEN 8 - a.dr_edges ELSE a.dr_edges END)`

/** Moves saved by the improvement, null without one. */
const SAVED_MOVES = `(JSON_EXTRACT(a.improvement, '$.originalMoves') - JSON_EXTRACT(a.improvement, '$.moves'))`

/** LIKE pattern on a stored DRM (`4c2e`) or ARM (`21`) column. */
function countPattern({ corners, edges }: CountFilter, arm: boolean) {
  return arm ? `${corners ?? '_'}${edges ?? '_'}` : `${corners ?? '%'}c${edges ?? '%'}e`
}

@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(Users)
    private readonly usersRepository: Repository<Users>,
    @InjectRepository(Submissions)
    private readonly submissionsRepository: Repository<Submissions>,
    @InjectRepository(Scrambles)
    private readonly scramblesRepository: Repository<Scrambles>,
    @InjectRepository(Competitions)
    private readonly competitionsRepository: Repository<Competitions>,
  ) {}

  private submissionBaseQuery() {
    const qb = this.submissionsRepository
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.user', 'u')
      .leftJoinAndSelect('s.scramble', 'sc')
      .leftJoinAndSelect('s.competition', 'c')
      .leftJoinAndSelect('c.user', 'cUser')
      .where('s.moves > 0')
      .andWhere('c.type NOT IN (:...excludedTypes)', { excludedTypes })
      .andWhere('c.sub_type NOT IN (:...excludedSubTypes)', { excludedSubTypes })
      .andWhere(
        new Brackets(qb => {
          qb.where('c.status = :ended', { ended: CompetitionStatus.ENDED }).orWhere('c.type = :practice', {
            practice: CompetitionType.PERSONAL_PRACTICE,
          })
        }),
      )
    return Submissions.withActivityCounts(qb)
  }

  private scrambleBaseQuery() {
    return this.scramblesRepository
      .createQueryBuilder('sc')
      .innerJoinAndSelect('sc.competition', 'c')
      .where('c.status != :notStarted', { notStarted: CompetitionStatus.NOT_STARTED })
  }

  private applyLikeTerms(qb: SelectQueryBuilder<any>, terms: SearchTerm[], fields: string[]) {
    terms.forEach((term, i) => {
      const param = `t${i}like`
      qb.andWhere(
        new Brackets(sub => {
          fields.forEach((field, fi) => {
            if (fi === 0) sub.where(`${field} LIKE :${param}`, { [param]: `%${term.value}%` })
            else sub.orWhere(`${field} LIKE :${param}`, { [param]: `%${term.value}%` })
          })
        }),
      )
    })
  }

  private applySubmissionTerms(qb: SelectQueryBuilder<Submissions>, terms: SearchTerm[]) {
    terms.forEach((term, i) => {
      const prefix = `t${i}`
      qb.andWhere(
        new Brackets(sub => {
          if (!term.exact) {
            let q = replaceQuote(term.value)
            let isNotation = false
            try {
              new Algorithm(q)
              isNotation = true
              if (q.endsWith("'")) q = q.slice(0, -1)
            } catch {}
            if (isNotation) {
              const notations: string[] = []
              for (const rotation of rotationString) notations.push(formatAlgorithm(`${rotation} ${q}`))
              const param = `${prefix}regexp`
              sub.where(`(s.solution REGEXP :${param} OR s.comment REGEXP :${param})`, {
                [param]: `(${notations.join('|')})\\b`,
              })
              return
            }
          }
          const param = `${prefix}like`
          sub.where(`(s.solution LIKE :${param} OR s.comment LIKE :${param})`, {
            [param]: `%${term.value}%`,
          })
        }),
      )
    })
  }

  async searchAll(dto: SearchDto) {
    const terms = parseSearchQuery(dto.q ?? '')
    if (terms.length === 0) {
      return { users: [], submissions: [], scrambles: [], competitions: [] }
    }

    const limit = dto.limit ?? 5

    const [users, submissions, scrambles, competitions] = await Promise.all([
      (() => {
        const qb = this.usersRepository.createQueryBuilder('u').where('u.source != :merged', { merged: 'MERGED' })
        this.applyLikeTerms(qb, terms, ['u.name', 'u.wca_id'])
        return qb.orderBy('u.name', 'ASC').take(limit).getMany()
      })(),

      (() => {
        const qb = this.submissionBaseQuery()
        this.applyLikeTerms(qb, terms, ['s.solution', 's.comment'])
        // take() with joins needs property paths, not column names, in orderBy.
        return qb.orderBy('s.createdAt', 'DESC').addOrderBy('s.id', 'DESC').take(limit).getMany()
      })(),

      (() => {
        const qb = this.scrambleBaseQuery()
        this.applyLikeTerms(qb, terms, ['sc.scramble'])
        return qb.orderBy('sc.createdAt', 'DESC').take(limit).getMany()
      })(),

      (() => {
        const qb = this.competitionsRepository.createQueryBuilder('c').leftJoinAndSelect('c.user', 'u')
        this.applyLikeTerms(qb, terms, ['c.name'])
        return qb.orderBy('c.startTime', 'DESC').take(limit).getMany()
      })(),
    ])

    return { users, submissions, scrambles, competitions }
  }

  private applyNumeric(qb: SelectQueryBuilder<any>, column: string, filter: NumericFilter | undefined, name: string) {
    if (filter?.min !== undefined) qb.andWhere(`${column} >= :${name}Min`, { [`${name}Min`]: filter.min })
    if (filter?.max !== undefined) qb.andWhere(`${column} <= :${name}Max`, { [`${name}Max`]: filter.max })
  }

  private applyAnalysisFilters(qb: SelectQueryBuilder<any>, filters: AnalysisFilters) {
    qb.innerJoin(SubmissionAnalyses, 'a', 'a.submission_id = s.id')
    if (filters.trigger) qb.andWhere('a.trigger_key IN (:...triggerKeys)', { triggerKeys: filters.trigger })
    if (filters.rzp) qb.andWhere('a.rzp LIKE :rzp', { rzp: countPattern(filters.rzp, false) })
    if (filters.arm) qb.andWhere('a.arm LIKE :arm', { arm: countPattern(filters.arm, true) })
    if (filters.switch === 'yes') qb.andWhere('a.switch_stage IS NOT NULL')
    else if (filters.switch === 'no') qb.andWhere('a.switch_stage IS NULL')
    else if (filters.switch === 'both') qb.andWhere(`a.switch_stage = 'both'`)
    else if (filters.switch) qb.andWhere(`a.${filters.switch}_switch_drm IS NOT NULL`)
    // Without a stage, the switch DRM/ARM may be at either switch.
    const stages = filters.switch === 'eo' || filters.switch === 'rzp' ? [filters.switch] : ['eo', 'rzp']
    if (filters.switchDrm || filters.switchArm) {
      qb.andWhere(
        new Brackets(sub => {
          for (const stage of stages) {
            sub.orWhere(
              new Brackets(one => {
                if (filters.switchDrm)
                  one.where(`a.${stage}_switch_drm LIKE :switchDrm`, {
                    switchDrm: countPattern(filters.switchDrm, false),
                  })
                if (filters.switchArm)
                  one.andWhere(`a.${stage}_switch_arm LIKE :switchArm`, {
                    switchArm: countPattern(filters.switchArm, true),
                  })
              }),
            )
          }
        }),
      )
    }
    if (filters.subset) {
      // Mirror subsets are stored merged (2c3/6c3), so either half matches.
      qb.andWhere('(a.htr_subset = :subset OR a.htr_subset LIKE :subsetFirst OR a.htr_subset LIKE :subsetSecond)', {
        subset: filters.subset,
        subsetFirst: `${filters.subset}/%`,
        subsetSecond: `%/${filters.subset}`,
      })
    }
    if (filters.corners) qb.andWhere('a.dr_corners = :corners', { corners: filters.corners })
    if (filters.outcome) qb.andWhere('a.outcome = :outcome', { outcome: filters.outcome })
    if (filters.niss !== undefined) qb.andWhere('a.niss = :niss', { niss: filters.niss })
    if (filters.eoNiss !== undefined) qb.andWhere('a.eo_niss = :eoNiss', { eoNiss: filters.eoNiss })
    this.applyNumeric(qb, CANONICAL_DR_EDGES, filters.edges, 'edges')
    this.applyNumeric(qb, 'a.dr_qt', filters.qt, 'qt')
    this.applyNumeric(qb, 'a.eo_moves', filters.eo, 'eo')
    this.applyNumeric(qb, 'a.dr_moves', filters.dr, 'dr')
    this.applyNumeric(qb, 'a.htr_moves', filters.htr, 'htr')
    if (typeof filters.improve === 'boolean') qb.andWhere(`${SAVED_MOVES} IS ${filters.improve ? 'NOT NULL' : 'NULL'}`)
    else this.applyNumeric(qb, SAVED_MOVES, filters.improve, 'improve')
    filters.rule?.forEach((rule, i) =>
      qb.andWhere(
        `JSON_SEARCH(a.improvement, 'one', :rule${i}, NULL, '$.steps[*].rules', '$.steps[*].method', '$.steps[*].methods') IS NOT NULL`,
        { [`rule${i}`]: rule },
      ),
    )
    for (const facet of filters.missing ?? []) qb.andWhere(`a.${FACET_COLUMNS[facet]} IS NULL`)
    for (const step of filters.optimal ?? []) {
      if (step === 'dr') qb.andWhere('a.optimal_dr IS NOT NULL AND a.dr_step_moves <= a.optimal_dr')
      else if (step === 'htr') qb.andWhere('a.optimal_htr IS NOT NULL AND a.htr_moves - a.dr_moves <= a.optimal_htr')
      else
        qb.andWhere(
          'a.optimal_dr_finish IS NOT NULL AND a.final_moves - a.dr_moves <= COALESCE(a.optimal_dr_finish_free, a.optimal_dr_finish)',
        )
    }
  }

  /** Text terms, `key:value` analysis filters and form filters shared by the list and its facets. */
  private applySubmissionFilters(qb: SelectQueryBuilder<Submissions>, dto: SearchSubmissionsDto) {
    const { filters, rest } = extractAnalysisFilters(dto.q ?? '')
    const terms = parseSearchQuery(rest)
    if (terms.length > 0) this.applySubmissionTerms(qb, terms)
    if (hasAnalysisFilters(filters) || dto.analyzed) this.applyAnalysisFilters(qb, filters)
    if (filters.user) {
      qb.andWhere(
        new Brackets(sub => {
          // Names often combine latin and native scripts, e.g. "Nachuan Sun (孙纳川)".
          sub
            .where('u.name LIKE :userName', { userName: `%${filters.user!.replace(/[\\%_]/g, '\\$&')}%` })
            .orWhere('u.wca_id = :userWcaId', { userWcaId: filters.user })
          if (/^\d+$/.test(filters.user!)) sub.orWhere('u.id = :userId', { userId: Number(filters.user) })
        }),
      )
    }
    if (dto.userId !== undefined) {
      qb.andWhere('s.user_id = :userIdExact', { userIdExact: dto.userId })
    }
    if (dto.minMoves !== undefined) {
      qb.andWhere('s.moves >= :minMoves', { minMoves: dto.minMoves })
    }
    if (dto.maxMoves !== undefined) {
      qb.andWhere('s.moves <= :maxMoves', { maxMoves: dto.maxMoves })
    }
    if (dto.tz) {
      if (dto.startDate) {
        qb.andWhere('s.created_at >= :startDate', { startDate: dayjs.tz(dto.startDate, dto.tz).toDate() })
      }
      if (dto.endDate) {
        qb.andWhere('s.created_at < :endDate', { endDate: dayjs.tz(dto.endDate, dto.tz).add(1, 'day').toDate() })
      }
    } else {
      if (dto.startDate) {
        qb.andWhere('s.created_at >= :startDate', { startDate: dto.startDate })
      }
      if (dto.endDate) {
        qb.andWhere('s.created_at <= :endDate', { endDate: `${dto.endDate} 23:59:59` })
      }
    }
  }

  async searchSubmissions(dto: SearchSubmissionsDto) {
    const qb = this.submissionBaseQuery()
    this.applySubmissionFilters(qb, dto)

    qb.orderBy('s.created_at', 'DESC').addOrderBy('s.id', 'DESC')

    return paginate(qb, { page: dto.page, limit: dto.limit })
  }

  /**
   * Counts of the most common analysis values among the matching submissions. Each facet ignores its own
   * filter, so the other values stay selectable. `other` counts the values beyond the top ones and `none`
   * the submissions without a value.
   */
  async submissionFacets(dto: SearchSubmissionFacetsDto) {
    const expand = new Set(dto.expand?.split(',') ?? [])
    const base = (q: string | undefined) => {
      const qb = this.submissionsRepository
        .createQueryBuilder('s')
        .innerJoin('s.competition', 'c')
        .innerJoin('s.user', 'u')
        .where('s.moves > 0')
        .andWhere('c.type NOT IN (:...excludedTypes)', { excludedTypes: facetExcludedTypes })
        .andWhere('c.sub_type NOT IN (:...excludedSubTypes)', { excludedSubTypes })
        .andWhere(
          new Brackets(sub => {
            sub.where('c.status = :ended', { ended: CompetitionStatus.ENDED }).orWhere('c.type = :practice', {
              practice: CompetitionType.PERSONAL_PRACTICE,
            })
          }),
        )
      this.applySubmissionFilters(qb, { ...dto, q, analyzed: true })
      return qb
    }
    const counts = async (name: SearchFacet, column: string) => {
      const rows: { value: string | null; count: string }[] = await base(
        removeQueryFilters(dto.q ?? '', FACET_FILTER_KEYS[name]),
      )
        .select(`a.${column}`, 'value')
        .addSelect('COUNT(*)', 'count')
        .groupBy('value')
        .orderBy('count', 'DESC')
        .addOrderBy('value', 'ASC')
        .getRawMany()
      return rows.map(r => ({ value: r.value, count: Number(r.count) }))
    }
    const facet = async (name: NullableFacet | 'outcome', limit: number) => {
      const rows = await counts(name, FACET_COLUMNS[name])
      const values = rows.filter((r): r is { value: string; count: number } => r.value !== null)
      const items = expand.has(name) ? values : values.slice(0, limit)
      return {
        items,
        other: values.slice(items.length).reduce((sum, r) => sum + r.count, 0),
        none: rows.find(r => r.value === null)?.count ?? 0,
      }
    }
    const switchFacet = async () =>
      (await counts('switch', 'switch_stage')).filter((r): r is { value: string; count: number } => r.value !== null)
    const eoNiss = async () => {
      const count = await base(removeQueryFilters(dto.q ?? '', FACET_FILTER_KEYS.eoNiss))
        .andWhere('a.eo_niss = 1')
        .getCount()
      return count ? [{ value: 'yes', count }] : []
    }
    const improve = async () => {
      const rows: { value: string; count: string }[] = await base(
        removeQueryFilters(dto.q ?? '', FACET_FILTER_KEYS.improve),
      )
        .andWhere(`${SAVED_MOVES} IS NOT NULL`)
        .select(SAVED_MOVES, 'value')
        .addSelect('COUNT(*)', 'count')
        .groupBy('value')
        .orderBy('value', 'ASC')
        .getRawMany()
      return rows.map(r => ({ value: String(Number(r.value)), count: Number(r.count) }))
    }
    const averages = async () => {
      const row = await base(dto.q)
        .select('AVG(CASE WHEN s.moves < :dnf THEN s.moves END) / 100', 'moves')
        .addSelect('AVG(a.eo_moves)', 'eo')
        .addSelect('AVG(a.dr_moves)', 'dr')
        .addSelect('AVG(a.htr_moves)', 'htr')
        .setParameter('dnf', DNF)
        .getRawOne<Record<'moves' | 'eo' | 'dr' | 'htr', string | null>>()
      const num = (v: string | null | undefined) => (v === null || v === undefined ? null : Number(v))
      return { moves: num(row?.moves), eo: num(row?.eo), dr: num(row?.dr), htr: num(row?.htr) }
    }
    const histogram = async (column: string, where = `${column} IS NOT NULL`) => {
      const rows: { value: string; count: string }[] = await base(dto.q)
        .andWhere(where, { dnf: DNF })
        .select(column, 'value')
        .addSelect('COUNT(*)', 'count')
        .groupBy('value')
        .orderBy('value', 'ASC')
        .getRawMany()
      return rows.map(r => ({ value: Number(r.value), count: Number(r.count) }))
    }
    const distribution = async () => {
      if (!dto.distribution) return undefined
      const [eo, dr, htr, moves, qt] = await Promise.all([
        histogram('a.eo_moves'),
        histogram('a.dr_moves'),
        histogram('a.htr_moves'),
        histogram('FLOOR(s.moves / 100)', 's.moves < :dnf'),
        histogram('a.dr_qt'),
      ])
      return { eo, dr, htr, moves, qt }
    }
    const [total, average, outcome, rzp, arm, switchStage, eoNissFacet, subset, trigger, improveFacet, dist] =
      await Promise.all([
        base(dto.q).getCount(),
        averages(),
        facet('outcome', 10),
        facet('rzp', 20),
        facet('arm', 20),
        switchFacet(),
        eoNiss(),
        facet('subset', 30),
        facet('trigger', 30),
        improve(),
        distribution(),
      ])
    return {
      total,
      average,
      outcome,
      rzp,
      arm,
      switch: switchStage,
      eoNiss: eoNissFacet,
      subset,
      trigger,
      improve: improveFacet,
      distribution: dist,
    }
  }

  async searchScrambles(dto: SearchScramblesDto) {
    const qb = this.scrambleBaseQuery()

    const terms = parseSearchQuery(dto.q ?? '')
    if (terms.length > 0) this.applyLikeTerms(qb, terms, ['sc.scramble'])
    if (dto.startDate) {
      qb.andWhere('sc.created_at >= :startDate', { startDate: dto.startDate })
    }
    if (dto.endDate) {
      qb.andWhere('sc.created_at <= :endDate', { endDate: `${dto.endDate} 23:59:59` })
    }

    qb.orderBy('sc.createdAt', 'DESC')

    return paginate(qb, { page: dto.page, limit: dto.limit })
  }

  async searchCompetitions(dto: SearchCompetitionsDto) {
    const qb = this.competitionsRepository.createQueryBuilder('c').leftJoinAndSelect('c.user', 'u')

    const terms = parseSearchQuery(dto.q ?? '')
    if (terms.length > 0) this.applyLikeTerms(qb, terms, ['c.name'])
    if (dto.type !== undefined) {
      qb.andWhere('c.type = :type', { type: dto.type })
    }
    if (dto.startDate) {
      qb.andWhere('c.start_time >= :startDate', { startDate: dto.startDate })
    }
    if (dto.endDate) {
      qb.andWhere('c.start_time <= :endDate', { endDate: `${dto.endDate} 23:59:59` })
    }

    qb.orderBy('c.start_time', 'DESC')

    return paginate(qb, { page: dto.page, limit: dto.limit })
  }
}
