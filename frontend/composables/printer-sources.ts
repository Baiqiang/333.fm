import type { Competition, Endless, Practice, Progress, Scramble, UserProgress } from '~/utils/competition'
import type { InsertionFinder } from '~/utils/if'
import type { LeagueSeason } from '~/utils/league'
import type { PrinterScramble } from '~/utils/printer/scramble'
import type { PrinterErrorCode, PrinterImport, PrinterSource } from '~/utils/printer/source'
import type { User } from '~/utils/user'
import type { WcaReconstructionCompetitionData } from '~/utils/wca'
import { competitionPath, CompetitionStatus, CompetitionSubType, CompetitionType } from '~/utils/competition'
import { generatePrinterScramble, toPrinterScramble } from '~/utils/printer/scramble'
import { isHiddenPrinterCompetition, isPrinterUserId, parsePrinterSource, positiveInteger, printerAttemptAnchor, PrinterError } from '~/utils/printer/source'

interface PrinterBatch {
  kind: PrinterSource['kind'] | 'random' | 'scramble'
  name?: string
  competition?: Competition
  path?: string
  target?: string
  scrambles: PrinterScramble[]
}

export function printerErrorCode(error: unknown): PrinterErrorCode {
  return error instanceof PrinterError ? error.code : 'network'
}

export function usePrinterSources() {
  const nuxt = useNuxtApp()
  const user = useUser()

  async function get<T>(path: string, signal: AbortSignal, gated = false) {
    try {
      return await nuxt.runWithContext<() => Promise<T>>(() => useClientApi<T>(path, { signal, timeout: 15_000, retry: 0 }))
    }
    catch (error) {
      signal.throwIfAborted()
      const status = (error as { statusCode?: number } | null)?.statusCode
      if (status === 401 || status === 403 || (gated && status === 400))
        throw new PrinterError('locked')
      if (status === 404)
        throw new PrinterError('notFound')
      throw new PrinterError('network')
    }
  }

  function array<T>(value: T[] | undefined): T[] {
    if (!Array.isArray(value))
      throw new PrinterError('invalidData')
    return value
  }

  async function practices(owner: string, signal: AbortSignal) {
    if (!isPrinterUserId(owner))
      throw new PrinterError('invalidInput')
    const result = await get<{ created: Practice[] }>(`/practice/${encodeURIComponent(owner.toUpperCase())}/competitions`, signal)
    return array(result?.created)
  }

  async function seasons(signal: AbortSignal) {
    return array(await get<LeagueSeason[]>('/league/seasons', signal))
  }

  async function leagueWeeks(season: number, signal: AbortSignal) {
    const result = await get<LeagueSeason>(`/league/season/${season}`, signal)
    return array(result?.competitions)
  }

  async function endlessSeasons(signal: AbortSignal) {
    const paths = ['/endless/on-going', '/endless/ended']
    const seasons = await Promise.all(paths.map(path => get<Endless[]>(path, signal)))
    return seasons.flatMap(array)
  }

  async function endlessSeason(alias: string, signal: AbortSignal) {
    const path = `/endless/${encodeURIComponent(alias)}`
    const competition = await get<Endless>(path, signal)
    if (!competition || !Array.isArray(competition.levels))
      throw new PrinterError('invalidData')
    return competition
  }

  async function endlessLevels(alias: string, signal: AbortSignal) {
    const competition = await endlessSeason(alias, signal)
    if (competition.subType === CompetitionSubType.HIDDEN_SCRAMBLE)
      throw new PrinterError('hidden')

    const progress = user.signedIn
      ? await get<UserProgress>(`/endless/${encodeURIComponent(alias)}/progress`, signal, true)
      : null
    const unlocked = progress?.next?.level ?? 1
    return competition.levels.map(level => level.level).filter(positiveInteger).sort((a, b) => a - b).map(level => ({ level, locked: level > unlocked }))
  }

  function batchFromScrambles(
    source: PrinterSource,
    records: Scramble[],
    competition?: Competition | null,
    name = competition?.name,
  ): PrinterBatch {
    if (competition && isHiddenPrinterCompetition(competition))
      throw new PrinterError('hidden')

    const entries = array(records)
    const roundOf = (item: Scramble) => source.kind === 'wca' ? item.roundNumber ?? 1 : undefined
    const keyOf = (item: Scramble) => printerAttemptAnchor(item.number, roundOf(item))
    if (!entries.every(item => item && positiveInteger(item.number)
      && (item.roundNumber === undefined || item.roundNumber === null || positiveInteger(item.roundNumber))
      && typeof item.scramble === 'string')) {
      throw new PrinterError('invalidData')
    }

    const printable = entries.filter(item => item.scramble.trim())
    if (source.target && !printable.some(item => keyOf(item) === source.target)) {
      if (entries.some(item => keyOf(item) === source.target))
        throw new PrinterError('unpublished')
      throw new PrinterError('notFound')
    }
    if (!printable.length)
      throw new PrinterError('unpublished')

    const scrambles = printable
      .map(item => toPrinterScramble(item.scramble, item.number, roundOf(item)))
      .sort((a, b) => (a.roundNumber ?? 0) - (b.roundNumber ?? 0) || a.number - b.number)
    if (new Set(scrambles.map(item => item.key)).size !== scrambles.length)
      throw new PrinterError('invalidData')

    return {
      kind: source.kind,
      target: source.target,
      path: source.target && !source.path.startsWith('/chain/') ? `${source.path}#${source.target}` : source.path,
      name,
      competition: competition ?? undefined,
      scrambles,
    }
  }

  async function loadSource(source: PrinterSource, signal: AbortSignal): Promise<PrinterBatch> {
    if (source.kind === 'endless') {
      const { alias, level } = source
      const season = await endlessSeason(alias, signal)
      if (season.subType === CompetitionSubType.HIDDEN_SCRAMBLE)
        throw new PrinterError('hidden')
      if (!season.levels.some(entry => entry.level === level))
        throw new PrinterError('notFound')
      if (!user.signedIn && level > 1)
        throw new PrinterError('locked')
      const result = await get<Progress>(source.path, signal, true)
      const item = result?.scramble
      if (item?.cubieCube && !item.scramble?.trim())
        throw new PrinterError('hidden')
      if (!item || item.number !== level)
        throw new PrinterError('invalidData')
      return batchFromScrambles(source, [item], season)
    }

    if (source.kind === 'finder') {
      const result = await get<InsertionFinder>(source.apiPath, signal)
      if (typeof result?.scramble !== 'string')
        throw new PrinterError('invalidData')
      return { kind: source.kind, path: source.path, name: result.name || undefined, scrambles: [toPrinterScramble(result.scramble)] }
    }

    if (source.kind === 'wca') {
      const result = await get<WcaReconstructionCompetitionData>(source.apiPath, signal)
      return batchFromScrambles(source, array(result?.scrambles), result?.competition, result?.competition?.name || source.path.split('/').at(-1))
    }

    let path: string
    if (source.kind === 'practice') {
      const profile = await get<User>(`/profile/${encodeURIComponent(source.owner)}`, signal)
      if (typeof profile?.id !== 'number' || !positiveInteger(profile.id))
        throw new PrinterError('invalidData')
      path = `/practice/practice-${profile.id}-${source.index}`
    }
    else {
      path = source.apiPath
    }

    const result = await get<Competition>(path, signal)
    if (!result?.alias)
      throw new PrinterError('notFound')
    if (result.status === CompetitionStatus.NOT_STARTED)
      throw new PrinterError('unpublished')
    return batchFromScrambles(source, result.scrambles ?? [], result)
  }

  async function load(request: PrinterImport, signal: AbortSignal): Promise<PrinterBatch> {
    if (request.kind === 'scramble') {
      try {
        return { kind: 'scramble', name: request.title?.trim(), scrambles: [toPrinterScramble(request.scramble)] }
      }
      catch {
        throw new PrinterError('invalidScramble')
      }
    }
    if (request.kind === 'random')
      return { kind: 'random', scrambles: [toPrinterScramble(await generatePrinterScramble(signal))] }

    if (request.kind === 'ongoing') {
      const result = await get<Competition>(`/${request.event}/on-going`, signal)
      const type = request.event === 'daily' ? CompetitionType.DAILY : CompetitionType.WEEKLY
      if (!result?.alias || result.type !== type)
        throw new PrinterError('notFound')
      return batchFromScrambles(parsePrinterSource(competitionPath(result)), result.scrambles ?? [], result)
    }
    return loadSource(parsePrinterSource(request.url, window.location.origin), signal)
  }

  return { load, practices, seasons, leagueWeeks, endlessSeasons, endlessLevels }
}

export function usePrinterCatalog<K, T>(key: Ref<K | undefined>, load: (key: K, signal: AbortSignal) => Promise<T[]>) {
  const items = shallowRef<T[]>([])
  const loading = ref(false)
  const error = ref<PrinterErrorCode>()
  const attempt = ref(0)

  watch([key, attempt], ([value], _, onCleanup) => {
    items.value = []
    error.value = undefined
    loading.value = import.meta.client && value !== undefined
    if (!loading.value || value === undefined)
      return

    const controller = new AbortController()
    const { signal } = controller
    onCleanup(() => controller.abort())
    load(value, signal).then((result) => {
      if (!signal.aborted)
        items.value = result
    }).catch((reason) => {
      if (!signal.aborted)
        error.value = printerErrorCode(reason)
    }).finally(() => {
      if (!signal.aborted)
        loading.value = false
    })
  }, { immediate: true })

  return { items, loading, error, retry: () => attempt.value++ }
}
