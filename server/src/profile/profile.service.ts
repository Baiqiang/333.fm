import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import dayjs from 'dayjs'
import { IPaginationOptions, paginate } from 'nestjs-typeorm-paginate'
import { Brackets, FindOptionsWhere, In, Repository, TreeRepository } from 'typeorm'

import { Comments } from '@/entities/comments.entity'
import {
  CompetitionFormat,
  CompetitionMode,
  Competitions,
  CompetitionStatus,
  CompetitionSubType,
  CompetitionType,
} from '@/entities/competitions.entity'
import { LeagueDuels } from '@/entities/league-duels.entity'
import { LeagueEloHistories } from '@/entities/league-elo-histories.entity'
import { LeagueElos } from '@/entities/league-elos.entity'
import { LeagueResults } from '@/entities/league-results.entity'
import { LeagueStandings } from '@/entities/league-standings.entity'
import { DNF, DNS, Results } from '@/entities/results.entity'
import { Scrambles } from '@/entities/scrambles.entity'
import { SubmissionPhase, Submissions } from '@/entities/submissions.entity'
import { UserActivities } from '@/entities/user-activities.entity'
import { Users } from '@/entities/users.entity'
import { UserService } from '@/user/user.service'
import { COMPETITION_TIMEZONE } from '@/utils'

const SCORED_TYPES = [
  CompetitionType.WEEKLY,
  CompetitionType.DAILY,
  CompetitionType.LEAGUE,
  CompetitionType.PERSONAL_PRACTICE,
  CompetitionType.WCA_RECONSTRUCTION,
]
const SCORED_SUB_TYPES = [CompetitionSubType.REGULAR, CompetitionSubType.HIDDEN_SCRAMBLE]

@Injectable()
export class ProfileService {
  constructor(
    @InjectRepository(Competitions)
    private readonly competitionsRepository: Repository<Competitions>,
    @InjectRepository(Scrambles)
    private readonly scramblesRepository: Repository<Scrambles>,
    @InjectRepository(Submissions)
    private readonly submissionsRepository: TreeRepository<Submissions>,
    @InjectRepository(Results)
    private readonly resultsRepository: Repository<Results>,
    @InjectRepository(LeagueDuels)
    private readonly leagueDuelsRepository: Repository<LeagueDuels>,
    @InjectRepository(LeagueEloHistories)
    private readonly leagueEloHistoriesRepository: Repository<LeagueEloHistories>,
    @InjectRepository(LeagueElos)
    private readonly leagueElosRepository: Repository<LeagueElos>,
    @InjectRepository(LeagueResults)
    private readonly leagueResultsRepository: Repository<LeagueResults>,
    @InjectRepository(LeagueStandings)
    private readonly leagueStandingsRepository: Repository<LeagueStandings>,
    private readonly userService: UserService,
  ) {}

  async getUserRecords(user: Users) {
    const weeklyRecord = await this.getRecordByType(user, CompetitionType.WEEKLY, true)
    const dailyRecord = await this.getRecordByType(user, CompetitionType.DAILY, true)
    const leagueRecord = await this.getRecordByType(user, CompetitionType.LEAGUE, true)
    const practiceRecord = await this.getRecordByType(user, CompetitionType.PERSONAL_PRACTICE)
    const endlessCompetitions = await this.competitionsRepository.find({
      where: {
        type: CompetitionType.ENDLESS,
      },
    })
    const endlessBests = await this.submissionsRepository
      .createQueryBuilder('s')
      .leftJoin('s.result', 'r')
      .where('s.competition_id IN(:...competitionIds)', { competitionIds: endlessCompetitions.map(c => c.id) })
      .andWhere('s.user_id = :userId', { userId: user.id })
      .select([
        's.competition_id AS competitionId',
        'MIN(moves) AS single',
        'MIN(r.average) AS mean',
        'COUNT(s.id) AS levels',
      ])
      .groupBy('s.competition_id')
      .getRawMany<{
        competitionId: number
        levels: string
        single: number
        mean: number
      }>()
    const endlessCompetitionsMap = Object.fromEntries(endlessCompetitions.map(c => [c.id, c]))
    const endlessStatsMap: Record<
      number,
      {
        competition: Competitions
        single: number
        mean: number
        levels: number
      }
    > = {}
    for (const { competitionId, single, mean, levels } of endlessBests) {
      endlessStatsMap[competitionId] = {
        competition: endlessCompetitionsMap[competitionId],
        single,
        mean: Math.floor(mean),
        levels: parseInt(levels),
      }
    }
    const endlessRecords = Object.values(endlessStatsMap)
    endlessRecords.sort((a, b) => b.competition.id - a.competition.id)
    const submissionsCount = await this.submissionsRepository
      .createQueryBuilder('s')
      .select([
        'c.type as type',
        'COUNT(s.id) as count',
        'COUNT(DISTINCT s.scramble_id) as scrambleCount',
        'COUNT(DISTINCT c.id) as competitionCount',
      ])
      .leftJoin('s.competition', 'c')
      .where('s.user_id = :userId', { userId: user.id })
      .groupBy('c.type')
      .getRawMany<{ type: CompetitionType; count: number; scrambleCount: number; competitionCount: number }>()
    return {
      competitionRecords: [
        {
          type: 'weekly',
          record: weeklyRecord,
        },
        {
          type: 'daily',
          record: dailyRecord,
        },
        {
          type: 'league',
          record: leagueRecord,
        },
        {
          type: 'practice',
          record: practiceRecord,
        },
      ].filter(({ record }) => record.single > 0),
      endlessRecords,
      submissionsCount,
    }
  }

  private async getRecordByType(user: Users, type: CompetitionType, ended: boolean = false) {
    const bestQb = this.resultsRepository
      .createQueryBuilder('r')
      .leftJoin('r.competition', 'c')
      .where('r.user_id = :userId', { userId: user.id })
      .andWhere('c.type = :type', {
        type,
      })
      .select(['MIN(r.best) AS single'])
    if (type !== CompetitionType.LEAGUE) {
      bestQb.andWhere('r.mode = :mode', { mode: CompetitionMode.REGULAR })
    }
    if (ended) {
      bestQb.andWhere('c.status = :status', { status: CompetitionStatus.ENDED })
    }
    const averageQb = bestQb
      .clone()
      .andWhere('c.format = :format', { format: CompetitionFormat.MO3 })
      .andWhere('!JSON_CONTAINS(`values`, "0")')
      .select(['MIN(r.average) AS mean'])
    const { single } = await bestQb.getRawOne<{ single: number }>()
    const { mean } = await averageQb.getRawOne<{ mean: number }>()
    const competitionCondition: FindOptionsWhere<Competitions> = {
      type,
    }
    if (ended) {
      competitionCondition.status = CompetitionStatus.ENDED
    }
    const bestSingles = await this.submissionsRepository.find({
      where: {
        moves: single,
        userId: user.id,
        competition: competitionCondition,
      },
      relations: {
        result: {
          competition: {
            user: true,
          },
        },
      },
    })
    const bestMeans = await this.resultsRepository.find({
      where: {
        average: mean,
        userId: user.id,
        competition: competitionCondition,
      },
      relations: {
        competition: {
          user: true,
        },
        submissions: true,
      },
      order: {
        createdAt: 'DESC',
      },
    })
    return {
      single,
      mean,
      bestSingles: bestSingles.map(s => s.result),
      bestMeans: bestMeans.filter(r => r.submissions.length > 1),
    }
  }

  async getUserResultsByType(user: Users, type: CompetitionType) {
    const results = await this.resultsRepository.find({
      where: {
        userId: user.id,
        competition: {
          type,
          status: CompetitionStatus.ENDED,
        },
      },
      relations: {
        competition: true,
        submissions: {
          scramble: true,
        },
      },
      order: {
        competition: {
          startTime: 'DESC',
        },
      },
    })

    return results.filter(r => r.submissions.length > 0)
  }

  async getUserPracticeResults(user: Users) {
    const results = await this.resultsRepository.find({
      where: {
        userId: user.id,
        competition: {
          type: CompetitionType.PERSONAL_PRACTICE,
        },
      },
      relations: {
        competition: {
          user: true,
        },
        submissions: {
          scramble: true,
        },
      },
      order: {
        updatedAt: 'DESC',
      },
    })

    return results.filter(r => r.submissions.length > 0)
  }

  async getUserEndlessSubmissions(user: Users, currentUser?: Users, alias?: string) {
    const qb = this.submissionsRepository
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.scramble', 'sc')
      .leftJoinAndSelect('s.competition', 'c')
      .leftJoinAndSelect('c.user', 'u')
      .leftJoinAndSelect('s.attachments', 'a')
    const queryBuilder = Submissions.withActivityCounts(qb)
      .where('s.user_id = :userId', { userId: user.id })
      .andWhere('c.type = :type', { type: CompetitionType.ENDLESS })
      .orderBy('s.created_at', 'DESC')
    if (alias) {
      const endless = await this.competitionsRepository.findOne({
        where: {
          type: CompetitionType.ENDLESS,
          alias,
        },
      })
      if (endless) {
        queryBuilder.andWhere('s.competition_id = :competitionId', { competitionId: endless.id })
      }
    }
    const submissions = await queryBuilder.getMany()
    const scrambleIds = submissions.map(s => s.scrambleId)
    if (currentUser && currentUser.id === user.id) {
      for (const submission of submissions) {
        submission.hideSolution = false
      }
    } else {
      const submittedMap: Record<number, boolean> = {}
      if (currentUser) {
        await this.userService.loadUserActivities(currentUser, submissions)
        const currentUserSubmissions = await this.submissionsRepository.find({
          where: {
            scrambleId: In(scrambleIds),
            userId: currentUser.id,
          },
        })
        for (const submission of currentUserSubmissions) {
          submittedMap[submission.scrambleId] = true
        }
      }
      for (const submission of submissions) {
        submission.hideSolution = !submittedMap[submission.scrambleId]
        if (submission.hideSolution) {
          submission.removeSolution()
          submission.moves = 0
          submission.scramble.removeScramble()
        }
      }
    }
    return submissions
  }

  async getUserMoveStats(user: Users) {
    return this.submissionsRepository
      .createQueryBuilder('s')
      .innerJoin('s.competition', 'c')
      .select(['s.moves AS moves', 'c.type AS type', 's.created_at AS createdAt'])
      .where('s.user_id = :userId', { userId: user.id })
      .andWhere('s.phase = :phase', { phase: SubmissionPhase.FINISHED })
      .andWhere('s.moves > 0')
      .andWhere('s.moves != :dns', { dns: DNS })
      .andWhere(
        new Brackets(qb => {
          qb.where('c.type IN (:...types)', {
            types: [
              CompetitionType.WEEKLY,
              CompetitionType.DAILY,
              CompetitionType.LEAGUE,
              CompetitionType.PERSONAL_PRACTICE,
            ],
          }).orWhere('(c.type = :endless AND c.sub_type IN (:...endlessSubTypes))', {
            endless: CompetitionType.ENDLESS,
            endlessSubTypes: [CompetitionSubType.REGULAR, CompetitionSubType.BOSS_CHALLENGE],
          })
        }),
      )
      .orderBy('s.created_at', 'ASC')
      .addOrderBy('s.id', 'ASC')
      .getRawMany<{ moves: number; type: CompetitionType; createdAt: Date }>()
  }

  async getUserJoinedEndlesses(user: Users) {
    const competitions = await this.competitionsRepository.find({
      where: {
        type: CompetitionType.ENDLESS,
      },
    })
    const joinedEndlesses: Record<number, number> = {}
    await Promise.all(
      competitions.map(async competition => {
        const count = await this.submissionsRepository.count({
          where: {
            userId: user.id,
            competitionId: competition.id,
          },
        })
        joinedEndlesses[competition.id] = count
      }),
    )
    return competitions.filter(c => joinedEndlesses[c.id] > 0)
  }

  async getUserSubmissions(user: Users, type: number | undefined, options: IPaginationOptions, currentUser?: Users) {
    const qb = this.submissionsRepository
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.scramble', 'sc')
      .leftJoinAndSelect('s.competition', 'c')
      .leftJoinAndSelect('c.user', 'u')
      .leftJoinAndSelect('s.attachments', 'a')
    const queryBuilder = Submissions.withActivityCounts(qb)
      .where('s.user_id = :userId', { userId: user.id })
      .orderBy('s.created_at', 'DESC')
    if (Number.isFinite(type)) {
      queryBuilder.andWhere('c.type = :type', { type })
    }
    const data = await paginate<Submissions>(queryBuilder, options)
    const scrambleIds = await Promise.all(
      data.items.map(async item => {
        // fetch parent
        if (item.parentId) {
          await this.submissionsRepository.findAncestorsTree(item)
        }
        return item.scrambleId
      }),
    )
    if (currentUser && currentUser.id === user.id) {
      for (const submission of data.items) {
        submission.hideSolution = false
      }
    } else {
      const submittedMap: Record<number, boolean> = {}
      if (currentUser) {
        await this.userService.loadUserActivities(currentUser, data.items)
        const currentUserSubmissions = await this.submissionsRepository.find({
          where: {
            scrambleId: In(scrambleIds),
            userId: currentUser.id,
          },
        })
        for (const submission of currentUserSubmissions) {
          submittedMap[submission.scrambleId] = true
        }
      }
      for (const submission of data.items) {
        submission.hideSolution = !submittedMap[submission.scrambleId]
        if (
          [CompetitionType.WEEKLY, CompetitionType.DAILY].includes(submission.competition.type) &&
          submission.competition.hasEnded
        ) {
          submission.hideSolution = false
        }
        if (submission.competition.type === CompetitionType.LEAGUE) {
          submission.hideSolution = !submission.competition.hasEnded
        }
        if (submission.hideSolution) {
          submission.removeSolution()
          submission.moves = 0
          submission.scramble.removeScramble()
        }
      }
    }
    // filters
    data.meta.filters = []
    if (data.meta.totalItems > 0) {
      const competitions = await this.submissionsRepository
        .createQueryBuilder('s')
        .select(['c.type as type', 'COUNT(s.id) as count'])
        .leftJoin(Competitions, 'c', 'c.id = s.competition_id')
        .where('s.user_id = :id', { id: user.id })
        .groupBy('c.type')
        .getRawMany()
      data.meta.filters = competitions
    }
    return data
  }

  /** Activity and result stats of a calendar year; days, weeks and hours are counted in `tz`. */
  async getUserAnnualSummary(user: Users, year: number, tz: string = COMPETITION_TIMEZONE) {
    const start = dayjs.tz(`${year}-01-01`, tz)
    const range = { start: start.toDate(), end: start.add(1, 'year').toDate() }
    const span = await this.submissionsRepository
      .createQueryBuilder('s')
      .select('MIN(s.created_at)', 'first')
      .addSelect('MAX(s.created_at)', 'last')
      .where('s.user_id = :userId', { userId: user.id })
      .getRawOne<{ first: Date | null; last: Date | null }>()
    const years: number[] = []
    if (span?.first && span.last) {
      const first = dayjs(span.first).tz(tz).year()
      for (let y = dayjs(span.last).tz(tz).year(); y >= first; y--) years.push(y)
    }
    const rows = await this.submissionsRepository
      .createQueryBuilder('s')
      .innerJoin('s.competition', 'c')
      .select([
        's.id AS id',
        's.moves AS moves',
        's.mode AS mode',
        's.created_at AS createdAt',
        's.competition_id AS competitionId',
        'c.type AS type',
        'c.sub_type AS subType',
        'c.status AS status',
      ])
      .where('s.user_id = :userId', { userId: user.id })
      .andWhere('s.created_at >= :start AND s.created_at < :end', range)
      .orderBy('s.created_at', 'ASC')
      .getRawMany<{
        id: number
        moves: number
        mode: CompetitionMode
        createdAt: Date
        competitionId: number
        type: CompetitionType
        subType: CompetitionSubType
        status: CompetitionStatus
      }>()

    const visible = (r: (typeof rows)[number]) =>
      r.status === CompetitionStatus.ENDED || r.type === CompetitionType.PERSONAL_PRACTICE
    // Full solutions counted in moves, as in the personal records.
    const scored = rows.filter(
      r =>
        visible(r) &&
        r.moves > 0 &&
        r.mode === CompetitionMode.REGULAR &&
        SCORED_TYPES.includes(r.type) &&
        SCORED_SUB_TYPES.includes(r.subType),
    )
    const valid = scored.filter(r => r.moves < DNF)

    const days: Record<string, number> = {}
    const weeks: Record<string, number> = {}
    const months = Array<number>(12).fill(0)
    const weekdays = Array<number>(7).fill(0)
    const hours = Array<number>(24).fill(0)
    const byType: Record<number, number> = {}
    for (const r of rows) {
      const d = dayjs(r.createdAt).tz(tz)
      const weekday = (d.day() + 6) % 7
      const day = d.format('YYYY-MM-DD')
      const week = d.subtract(weekday, 'day').format('YYYY-MM-DD')
      days[day] = (days[day] ?? 0) + 1
      weeks[week] = (weeks[week] ?? 0) + 1
      months[d.month()]++
      weekdays[weekday]++
      hours[d.hour()]++
      byType[r.type] = (byType[r.type] ?? 0) + 1
    }
    const busiest = (counts: Record<string, number>) => {
      const [key, count] = Object.entries(counts).reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0])
      return key ? { key, count } : null
    }
    let longestStreak: { days: number; start: string; end: string } | null = null
    let streakStart = ''
    let previous: dayjs.Dayjs | null = null
    for (const day of Object.keys(days).sort()) {
      const d = dayjs.utc(day)
      if (!previous || d.diff(previous, 'day') !== 1) streakStart = day
      const length = d.diff(dayjs.utc(streakStart), 'day') + 1
      if (!longestStreak || length > longestStreak.days) longestStreak = { days: length, start: streakStart, end: day }
      previous = d
    }

    const distribution: Record<number, number> = {}
    for (const r of valid) distribution[r.moves] = (distribution[r.moves] ?? 0) + 1
    const mostCommon = busiest(distribution)
    const best = valid.reduce<(typeof valid)[number] | null>((a, b) => (!a || b.moves < a.moves ? b : a), null)
    const worst = valid.reduce<(typeof valid)[number] | null>((a, b) => (!a || b.moves > a.moves ? b : a), null)
    const mean = (list: { moves: number }[]) =>
      list.length ? list.reduce((sum, r) => sum + r.moves, 0) / list.length : null

    const ids = rows.map(r => r.id)
    const likeRows = ids.length
      ? await this.submissionsRepository.manager
          .createQueryBuilder(UserActivities, 'ua')
          .select('ua.submission_id', 'id')
          .addSelect('COUNT(*)', 'count')
          .where('ua.submission_id IN (:...ids)', { ids })
          .andWhere('ua.like = 1')
          .andWhere('ua.user_id != :userId', { userId: user.id })
          .groupBy('ua.submission_id')
          .getRawMany<{ id: number; count: string }>()
      : []
    const likes = Object.fromEntries(likeRows.map(r => [r.id, Number(r.count)]))
    const comments = ids.length
      ? await this.submissionsRepository.manager
          .createQueryBuilder(Comments, 'cm')
          .where('cm.submission_id IN (:...ids)', { ids })
          .andWhere('cm.user_id != :userId', { userId: user.id })
          .getCount()
      : 0
    const mostLiked = rows
      .filter(r => visible(r) && likes[r.id])
      .reduce<(typeof rows)[number] | null>((a, b) => (!a || likes[b.id] > likes[a.id] ? b : a), null)

    const loadHighlight = async (row: { id: number } | null) => {
      if (!row) return null
      const s = await this.submissionsRepository.findOne({
        where: { id: row.id },
        relations: { competition: { user: true }, scramble: true },
      })
      if (!s) return null
      return {
        id: s.id,
        moves: s.moves,
        likes: likes[s.id] ?? 0,
        createdAt: s.createdAt,
        competition: s.competition,
        scramble: { number: s.scramble.number, roundNumber: s.scramble.roundNumber },
      }
    }

    const scoredQuery = () =>
      this.submissionsRepository
        .createQueryBuilder('s')
        .innerJoin('s.competition', 'c')
        .where('s.user_id = :userId', { userId: user.id })
        .andWhere('s.moves > 0 AND s.moves < :dnf', { dnf: DNF })
        .andWhere('s.mode = :mode', { mode: CompetitionMode.REGULAR })
        .andWhere('c.type IN (:...types)', { types: SCORED_TYPES })
        .andWhere('c.sub_type IN (:...subTypes)', { subTypes: SCORED_SUB_TYPES })
        .andWhere('(c.status = :ended OR c.type = :practice)', {
          ended: CompetitionStatus.ENDED,
          practice: CompetitionType.PERSONAL_PRACTICE,
        })
    const lastYear = { start: start.subtract(1, 'year').toDate(), end: range.start }
    const [previousTotal, previousScored, allTime, attendance] = await Promise.all([
      this.submissionsRepository
        .createQueryBuilder('s')
        .where('s.user_id = :userId', { userId: user.id })
        .andWhere('s.created_at >= :start AND s.created_at < :end', lastYear)
        .getCount(),
      scoredQuery()
        .andWhere('s.created_at >= :start AND s.created_at < :end', lastYear)
        .select('AVG(s.moves)', 'mean')
        .getRawOne<{ mean: string | null }>(),
      scoredQuery().select('MIN(s.moves)', 'best').getRawOne<{ best: number | null }>(),
      Promise.all(
        [CompetitionType.WEEKLY, CompetitionType.DAILY].map(async type => {
          const total = await this.competitionsRepository
            .createQueryBuilder('c')
            .where('c.type = :type', { type })
            .andWhere('c.start_time >= :start AND c.start_time < :end', range)
            .andWhere('c.status != :notStarted', { notStarted: CompetitionStatus.NOT_STARTED })
            .getCount()
          const joined = await this.submissionsRepository
            .createQueryBuilder('s')
            .innerJoin('s.competition', 'c')
            .select('COUNT(DISTINCT c.id)', 'count')
            .where('s.user_id = :userId', { userId: user.id })
            .andWhere('c.type = :type', { type })
            .andWhere('c.start_time >= :start AND c.start_time < :end', range)
            .getRawOne<{ count: string }>()
          return { type, joined: Number(joined?.count ?? 0), total }
        }),
      ),
    ])

    const busiestDay = busiest(days)
    const busiestWeek = busiest(weeks)
    const busiestMonth = months.some(Boolean) ? months.indexOf(Math.max(...months)) : null
    const favoriteWeekday = weekdays.some(Boolean) ? weekdays.indexOf(Math.max(...weekdays)) : null
    return {
      year,
      years,
      total: rows.length,
      competitions: new Set(rows.map(r => r.competitionId)).size,
      byType: Object.entries(byType)
        .map(([type, count]) => ({ type: Number(type), count }))
        .sort((a, b) => b.count - a.count),
      activeDays: Object.keys(days).length,
      longestStreak,
      busiestDay: busiestDay && { date: busiestDay.key, count: busiestDay.count },
      busiestWeek: busiestWeek && { start: busiestWeek.key, count: busiestWeek.count },
      busiestMonth: busiestMonth === null ? null : { month: busiestMonth + 1, count: months[busiestMonth] },
      favoriteWeekday: favoriteWeekday === null ? null : { weekday: favoriteWeekday, count: weekdays[favoriteWeekday] },
      nightOwl: hours.slice(0, 6).reduce((a, b) => a + b, 0),
      firstSubmissionAt: rows[0]?.createdAt ?? null,
      lastSubmissionAt: rows[rows.length - 1]?.createdAt ?? null,
      days,
      months,
      weekdays,
      hours,
      attendance,
      moves: {
        count: scored.length,
        dnf: scored.length - valid.length,
        mean: mean(valid),
        mostCommon: mostCommon && { moves: Number(mostCommon.key), count: mostCommon.count },
        distribution: Object.entries(distribution)
          .map(([moves, count]) => ({ moves: Number(moves), count }))
          .sort((a, b) => a.moves - b.moves),
        allTimeBest: allTime?.best ?? null,
      },
      best: await loadHighlight(best),
      worst: await loadHighlight(worst),
      mostLiked: await loadHighlight(mostLiked),
      likes: Object.values(likes).reduce((a, b) => a + b, 0),
      comments,
      previous: {
        total: previousTotal,
        mean: previousScored?.mean === null || previousScored?.mean === undefined ? null : Number(previousScored.mean),
      },
    }
  }

  async getUserLeagueStats(user: Users) {
    const duels = await this.leagueDuelsRepository.find({
      where: [{ user1Id: user.id }, { user2Id: user.id }],
      relations: {
        competition: true,
        tier: true,
        season: true,
        user1: true,
        user2: true,
      },
      order: {
        competitionId: 'ASC',
      },
    })

    const standings = await this.leagueStandingsRepository.find({
      where: {
        userId: user.id,
      },
      relations: {
        season: true,
        tier: true,
      },
      order: {
        seasonId: 'ASC',
      },
    })

    const eloHistories = await this.leagueEloHistoriesRepository.find({
      where: {
        userId: user.id,
      },
      relations: {
        season: true,
      },
      order: {
        season: {
          number: 'ASC',
        },
        week: 'ASC',
      },
    })

    const elo = await this.leagueElosRepository.findOne({
      where: {
        userId: user.id,
      },
    })

    const leagueResults = await this.leagueResultsRepository.find({
      where: {
        userId: user.id,
      },
      order: {
        seasonId: 'ASC',
        week: 'ASC',
      },
    })

    return {
      duels,
      standings,
      eloHistories,
      currentElo: elo?.points ?? 0,
      leagueResults,
    }
  }
}
