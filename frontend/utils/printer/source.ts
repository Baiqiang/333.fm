import type { Competition, Scramble } from '~/utils/competition'
import { competitionPath, CompetitionSubType, CompetitionType } from '~/utils/competition'

const printerPath = '/tools/printer'
const siteOrigin = 'https://333.fm'
const userIdPattern = /^(?:\d{4}[A-Z]{4}\d{2}|[1-9]\d*)$/i
const segmentPattern = /^[\w-]+$/

export type PrinterErrorCode =
  | 'invalidLink' | 'invalidInput' | 'notFound' | 'unpublished' | 'locked'
  | 'hidden' | 'network' | 'invalidData' | 'invalidScramble' | 'generation'

export class PrinterError extends Error {
  constructor(readonly code: PrinterErrorCode) {
    super(code)
  }
}

interface SourcePath {
  path: string
  target?: string
}

export type PrinterSource = SourcePath & (
  | { kind: 'practice', owner: string, index: number }
  | { kind: 'endless', alias: string, level: number }
  | { kind: 'league' | 'daily' | 'weekly' | 'fun' | 'chain' | 'wca' | 'finder', apiPath: string }
)

export type PrinterImport =
  | { kind: 'link', url: string }
  | { kind: 'ongoing', event: 'daily' | 'weekly' }
  | { kind: 'random' }
  | { kind: 'scramble', scramble: string, title?: string }

export interface PrinterImportRequest {
  row: number
  request: PrinterImport
}

export interface PrinterImportFailure {
  row: number
  code: PrinterErrorCode
}

export function positiveInteger(value: string | number): boolean {
  const number = Number(value)
  return Number.isSafeInteger(number) && number > 0
}

export function isPrinterUserId(value: string): boolean {
  return userIdPattern.test(value) && (!/^\d+$/.test(value) || positiveInteger(value))
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false

  const date = new Date(`${value}T00:00:00Z`)
  return value.slice(0, 4) !== '0000' && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function printerWeekPath(year: number, week: number) {
  return `/weekly/${String(year).padStart(4, '0')}-${String(week).padStart(2, '0')}`
}

export function printerAttemptAnchor(number: number, roundNumber?: number) {
  return roundNumber ? `r${roundNumber}-a${number}` : `scramble-${number}`
}

export function parsePrinterSource(input: string, localOrigin?: string): PrinterSource {
  let url: URL
  try {
    const value = input.trim()
    url = new URL(value.startsWith('/') || value.includes('://') ? value : `https://${value}`, siteOrigin)
  }
  catch {
    throw new PrinterError('invalidLink')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || !(url.origin === localOrigin || (!url.port && ['333.fm', 'www.333.fm'].includes(url.hostname)))) {
    throw new PrinterError('invalidLink')
  }

  const path = url.pathname.replace(/\/+$/, '')
  const [, section, first = '', second = '', third = '', ...rest] = path.split('/')
  const target = url.hash.slice(1)
  const scrambleTarget = /^scramble-[1-9]\d*$/.test(target) ? target : undefined
  const attemptTarget = /^r[1-9]\d*-a[1-9]\d*$/.test(target) ? target : undefined
  const singleSlug = segmentPattern.test(first) && !second && !third && !rest.length

  if (section === 'practice' && isPrinterUserId(first) && /^\d+$/.test(second) && positiveInteger(second) && !third && !rest.length) {
    const owner = first.toUpperCase()
    const index = Number(second)
    return { kind: 'practice', path: `/practice/${owner}/${index}`, owner, index, target: scrambleTarget }
  }
  if (section === 'league' && /^\d+$/.test(first) && positiveInteger(first) && second === 'week'
    && /^\d+$/.test(third) && positiveInteger(third) && !rest.length) {
    const season = Number(first)
    const week = Number(third)
    return { kind: 'league', path: `/league/${season}/week/${week}`, apiPath: `/league/season/${season}/${week}`, target: scrambleTarget }
  }
  if (section === 'daily' && singleSlug && isDate(first))
    return { kind: 'daily', path, apiPath: path, target: scrambleTarget }

  if (section === 'weekly' && singleSlug && /^\d{4}-\d{1,2}$/.test(first)) {
    const [year, week] = first.split('-').map(Number)
    if (year > 0 && week >= 1 && week <= 53) {
      const weekPath = printerWeekPath(year, week)
      return { kind: 'weekly', path: weekPath, apiPath: weekPath, target: scrambleTarget }
    }
  }
  if (section === 'endless' && segmentPattern.test(first) && /^\d+$/.test(second) && positiveInteger(second) && !third && !rest.length) {
    const level = Number(second)
    const levelPath = `/endless/${first}/${level}`
    return { kind: 'endless', path: levelPath, alias: first, level }
  }
  if (section === 'fun-challenges' && singleSlug && !['admin', 'on-going'].includes(first))
    return { kind: 'fun', path, apiPath: path, target: scrambleTarget }

  if (section === 'chain') {
    if (!first && !second && !third && !rest.length)
      return { kind: 'chain', path: '/chain', apiPath: '/chain', target: scrambleTarget }

    if (/^\d+$/.test(first) && positiveInteger(first) && !rest.length
      && ((!second && !third) || (/^\d+$/.test(second) && !third) || (second === 'phase' && segmentPattern.test(third)))) {
      return { kind: 'chain', path, apiPath: '/chain', target: printerAttemptAnchor(Number(first)) }
    }
  }
  if (section === 'wca' && second && first === 'reconstruction' && segmentPattern.test(second)
    && (!third || segmentPattern.test(third)) && !rest.length) {
    const reconstructionPath = `/wca/reconstruction/${second}`
    return { kind: 'wca', path: reconstructionPath, apiPath: reconstructionPath, target: attemptTarget }
  }
  if ((section === 'if' || section === 'sf') && singleSlug)
    return { kind: 'finder', path, apiPath: `/if/${first}` }

  throw new PrinterError('invalidLink')
}

export function printerImportFromUrl(fullPath: string): PrinterImport | undefined {
  const url = new URL(fullPath, siteOrigin)
  if (url.searchParams.has('source'))
    return { kind: 'link', url: url.searchParams.get('source')! }

  const fragment = new URLSearchParams(url.hash.slice(1))
  const payload = fragment.get('scramble')
  if (payload?.startsWith('v1.')) {
    try {
      const { scramble, title } = JSON.parse(decodeURIComponent(payload.slice(3))) as { scramble?: unknown, title?: unknown }
      if (typeof scramble === 'string' && (title === undefined || typeof title === 'string'))
        return { kind: 'scramble', scramble, title }
    }
    catch {
      // A malformed portable link should report invalid input on the printer page.
    }
    return { kind: 'scramble', scramble: '' }
  }
  if (payload !== null)
    return { kind: 'scramble', scramble: payload, title: fragment.get('title') ?? undefined }
}

export function isHiddenPrinterCompetition(competition: Pick<Competition, 'type' | 'subType'>) {
  return competition.type === CompetitionType.ENDLESS && competition.subType === CompetitionSubType.HIDDEN_SCRAMBLE
}

export function scramblePrinterHref(
  scramble: string,
  options: { source?: string, title?: string, competition?: Competition, attempt?: Pick<Scramble, 'number' | 'roundNumber'> } = {},
): string | undefined {
  if (!scramble?.trim())
    return

  const { competition, attempt, source, title } = options
  if (competition && isHiddenPrinterCompetition(competition))
    return

  const round = competition?.type === CompetitionType.WCA_RECONSTRUCTION ? attempt?.roundNumber ?? 1 : attempt?.roundNumber
  const path = source ?? (competition && attempt && competition.type !== CompetitionType.FMC_CHAIN
    && competition.type !== CompetitionType.RANDOM
    ? competitionPath(competition, { ...attempt, roundNumber: round })
    : undefined)
  if (path)
    return `${printerPath}?source=${encodeURIComponent(path)}`

  // An Endless scramble must always be retrieved through its level endpoint.
  if (competition?.type === CompetitionType.ENDLESS)
    return

  const printTitle = title ?? competition?.name
  // Nuxt can decode and rebuild the hash when resolving the locale. Keep the
  // encoded payload inside one parameter so notation and titles survive that round trip.
  const payload = encodeURIComponent(JSON.stringify({ scramble, title: printTitle }))
  const fragment = new URLSearchParams({ scramble: `v1.${payload}` })
  return `${printerPath}#${fragment}`
}
