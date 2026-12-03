import { betterThan, DNS } from '@333fm/utils'

/** The three attempts determine the match result, not the mean of three. */
export function duelScores(result1: number[] = [DNS, DNS, DNS], result2: number[] = [DNS, DNS, DNS]) {
  let first = 0
  let second = 0
  for (let i = 0; i < 3; i++) {
    if (betterThan(result1[i], result2[i])) first++
    else if (betterThan(result2[i], result1[i])) second++
    else {
      first += 0.5
      second += 0.5
    }
  }
  return [first, second]
}

interface ScheduledDuel {
  competitionId: number
  tierId: number
  user1Id: number | null
  user2Id: number | null
}

interface WeeklyResult {
  competitionId: number
  userId: number
  values: number[]
}

/** The input contains only completed weeks; seasonWeeks still includes future weeks. */
export function expectedPointsByWeek(duels: ScheduledDuel[], results: WeeklyResult[], seasonWeeks: number) {
  const history = new Map<number, Map<number, number>>()
  const scores = new Map(results.map(r => [`${r.competitionId}:${r.userId}`, r.values]))
  const groups = new Map<string, { competitionId: number; players: Set<number> }>()
  for (const duel of duels) {
    const key = `${duel.competitionId}:${duel.tierId}`
    if (!groups.has(key)) groups.set(key, { competitionId: duel.competitionId, players: new Set() })
    const group = groups.get(key)!
    if (duel.user1Id != null) group.players.add(duel.user1Id)
    if (duel.user2Id != null) group.players.add(duel.user2Id)
  }
  for (const { competitionId, players } of groups.values()) {
    const ids = [...players]
    // Match generateSchedules: pad to weeks + 1, then to an even slot count.
    // Bye-vs-bye fixtures are not stored, so counting fixture rows is insufficient.
    const slots = Math.ceil(Math.max(seasonWeeks + 1, ids.length) / 2) * 2
    const weekly = new Map(ids.map(id => [id, 0]))
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const [a, b] = duelScores(scores.get(`${competitionId}:${ids[i]}`), scores.get(`${competitionId}:${ids[j]}`))
        const points = a > b ? 2 : a < b ? 0 : 1
        weekly.set(ids[i], weekly.get(ids[i])! + points)
        weekly.set(ids[j], weekly.get(ids[j])! + 2 - points)
      }
    }
    for (const [id, points] of weekly) {
      if (!history.has(id)) history.set(id, new Map())
      history.get(id)!.set(competitionId, points / (slots - 1))
    }
  }
  return history
}

export function leaguePointBreakdown(
  standings: { userId: number; points: number }[],
  duels: ScheduledDuel[],
  results: WeeklyResult[],
  seasonWeeks: number,
  leagueResults: { competitionId: number; userId: number; points: number }[],
) {
  const history = expectedPointsByWeek(duels, results, seasonWeeks)
  const actual = new Map(leagueResults.map(row => [`${row.competitionId}:${row.userId}`, row.points]))
  const byes = new Set<string>()
  for (const duel of duels) {
    if (duel.user1Id == null && duel.user2Id != null) byes.add(`${duel.competitionId}:${duel.user2Id}`)
    if (duel.user2Id == null && duel.user1Id != null) byes.add(`${duel.competitionId}:${duel.user1Id}`)
  }
  return standings.map(({ userId, points }) => {
    const weeks = Array.from(history.get(userId) ?? [], ([competitionId, expectedPoints]) => {
      const key = `${competitionId}:${userId}`
      return {
        competitionId,
        expectedPoints,
        points: actual.get(key) ?? (byes.has(key) ? 0 : null),
      }
    })
    return { userId, points, expectedPoints: weeks.reduce((sum, week) => sum + week.expectedPoints, 0), weeks }
  })
}
