import type { ImprovementRule } from './improvement-rule'
import { IMPROVEMENT_RULES } from './improvement-rule'
import { triggerQueryKeys } from './skeleton'

export interface SearchTerm {
  value: string
  exact: boolean
}

export interface NumericFilter {
  min?: number
  max?: number
}

export const OPTIMAL_STEPS = ['dr', 'htr', 'finish'] as const
export type OptimalStep = typeof OPTIMAL_STEPS[number]

/** Filters on solution step analyses, written as `key:value` in a search query. */
export interface AnalysisFilters {
  /** Solver name, WCA ID or user id. Not an analysis filter. */
  user?: string
  /** Canonical trigger keys, any of which matches. */
  trigger?: string[]
  /** DRM after EO, e.g. 4c4e, 4c or 4e. */
  rzp?: CountFilter
  /** ARM after EO, e.g. 2c1e, 2c or 1e. */
  arm?: CountFilter
  /** NISS switch: after EO, after RZP, after both, any, or none. */
  switch?: 'eo' | 'rzp' | 'both' | 'yes' | 'no'
  /** DRM / ARM at the moment of the switch. */
  switchDrm?: CountFilter
  switchArm?: CountFilter
  /** HTR subset name, e.g. 4a2 or 2c3/6c3. */
  subset?: string
  /** Raw DR corner subset, e.g. 4b2. */
  corners?: string
  edges?: NumericFilter
  qt?: NumericFilter
  /** Cumulative move counts after each step. */
  eo?: NumericFilter
  dr?: NumericFilter
  htr?: NumericFilter
  outcome?: string
  niss?: boolean
  /** The EO step uses both sides. */
  eoNiss?: boolean
  /** Steps that must be done optimally. */
  optimal?: OptimalStep[]
  /** Whether a shorter solution was found, or by how many moves. */
  improve?: boolean | NumericFilter
  /** Each used by the improvement: rules of equal sequences (`R10`), `slice` or `leave` (blockyfish). */
  rule?: (ImprovementRule | 'slice' | 'leave')[]
  /** Facets without a recognized value, written as `key:none`. */
  missing?: NullableFacet[]
}

/** Facets whose value may be unrecognized, filterable with `key:none`. */
export const NULLABLE_FACETS = ['subset', 'rzp', 'arm', 'trigger'] as const
export type NullableFacet = typeof NULLABLE_FACETS[number]
export const NONE_FILTER_VALUE = 'none'

const NULLABLE_FACET_KEYS: Record<string, NullableFacet> = { subset: 'subset', rzp: 'rzp', drm: 'rzp', arm: 'arm', trigger: 'trigger' }

export const ANALYSIS_FILTER_KEYS = ['user', 'trigger', 'rzp', 'drm', 'arm', 'switch', 'sdrm', 'sarm', 'subset', 'corners', 'edges', 'qt', 'eo', 'dr', 'htr', 'type', 'niss', 'eoniss', 'optimal', 'improve', 'rule'] as const

/** Bad corners and edges of a DRM or ARM filter; a missing count matches any. */
export interface CountFilter {
  corners?: number
  edges?: number
}

/** `4c2e`, `4c`, `2e` (DRM / ARM) or `ARM-2c1e`, `21` (ARM). */
function parseCounts(value: string, arm: boolean): CountFilter | null {
  const m = (arm ? /^(?:arm-?)?(?:(\d)(\d)|(?:(\d)c)?(?:(\d)e)?)$/i : /^()()(?:(\d)c)?(?:(\d)e)?$/i).exec(value)
  const corners = m?.[1] || m?.[3]
  const edges = m?.[2] || m?.[4]
  if (!corners && !edges)
    return null
  return { ...(corners && { corners: Number(corners) }), ...(edges && { edges: Number(edges) }) }
}

/** Stored DRM (`4c2e`) or ARM digits (`21`) of a filter with both counts, otherwise undefined. */
export function countFilterValue(filter: CountFilter | undefined, arm: boolean): string | undefined {
  if (filter?.corners === undefined || filter.edges === undefined)
    return undefined
  return arm ? `${filter.corners}${filter.edges}` : `${filter.corners}c${filter.edges}e`
}

function parseNumeric(value: string): NumericFilter | null {
  let m = /^(\d+)-(\d+)$/.exec(value)
  if (m)
    return { min: Number(m[1]), max: Number(m[2]) }
  m = /^(<=|>=|<|>|=)?(\d+)$/.exec(value)
  if (!m)
    return null
  const n = Number(m[2])
  switch (m[1]) {
    case '<=': return { max: n }
    case '<': return { max: n - 1 }
    case '>=': return { min: n }
    case '>': return { min: n + 1 }
    default: return { min: n, max: n }
  }
}

/**
 * Pull `key:value` analysis filters out of a search query. Values with spaces are double-quoted
 * (`trigger:"R U2 R'"`). Unknown keys stay in `rest`; recognized keys with bad values stay in `rest` and
 * are also listed in `invalid`.
 */
export function extractAnalysisFilters(query: string): { filters: AnalysisFilters, rest: string, invalid: string[] } {
  const filters: AnalysisFilters = {}
  const invalid: string[] = []
  const rest = query.replace(/(?<!\S)([a-z]+):(?:"([^"]*)"|(\S+))/gi, (whole, rawKey: string, quoted?: string, plain?: string) => {
    const key = rawKey.toLowerCase()
    const value = (quoted ?? plain ?? '').trim()
    if (!(ANALYSIS_FILTER_KEYS as readonly string[]).includes(key))
      return whole
    const nullable = NULLABLE_FACET_KEYS[key]
    if (nullable && value.toLowerCase() === NONE_FILTER_VALUE) {
      filters.missing = [...new Set([...(filters.missing ?? []), nullable])]
      return ' '
    }
    let ok = true
    const next: AnalysisFilters = {}
    switch (key) {
      case 'user':
        ok = value.length > 0
        next.user = value
        break
      case 'trigger': {
        const keys = triggerQueryKeys(value)
        ok = keys.length > 0
        if (ok)
          next.trigger = keys
        break
      }
      case 'rzp':
      case 'drm':
      case 'sdrm':
      case 'arm':
      case 'sarm': {
        const counts = parseCounts(value, key === 'arm' || key === 'sarm')
        ok = counts !== null
        if (counts)
          next[({ rzp: 'rzp', drm: 'rzp', sdrm: 'switchDrm', arm: 'arm', sarm: 'switchArm' } as const)[key]] = counts
        break
      }
      case 'switch': {
        const v = value.toLowerCase()
        ok = /^(eo|rzp|both|yes|no|true|false|1|0)$/.test(v)
        next.switch = v === 'eo' || v === 'rzp' || v === 'both' ? v : /^(yes|true|1)$/.test(v) ? 'yes' : 'no'
        break
      }
      case 'subset':
        ok = /^\d[a-c]\d?(?:\/\d[a-c]\d?)?$/i.test(value)
        next.subset = value.toLowerCase()
        break
      case 'corners':
        ok = /^\d[a-c]\d?$/i.test(value)
        next.corners = value.toLowerCase()
        break
      case 'type':
        next.outcome = value.toLowerCase()
        break
      case 'niss':
      case 'eoniss':
        ok = /^(yes|no|true|false|1|0)$/i.test(value)
        next[key === 'eoniss' ? 'eoNiss' : 'niss'] = /^(yes|true|1)$/i.test(value)
        break
      case 'optimal': {
        const steps = value.toLowerCase().split(',')
        ok = steps.every(s => (OPTIMAL_STEPS as readonly string[]).includes(s))
        next.optimal = steps as OptimalStep[]
        break
      }
      case 'improve': {
        const improve = /^(yes|true)$/i.test(value) ? true : /^(no|false)$/i.test(value) ? false : parseNumeric(value)
        ok = improve !== null
        if (improve !== null)
          next.improve = improve
        break
      }
      case 'rule': {
        const rules = value.split(',').map(r => (/^blockyfish$/i.test(r) ? 'leave' : /^r\d+$/i.test(r) ? r.toUpperCase() : r.toLowerCase()))
        ok = rules.every(r => r === 'slice' || r === 'leave' || IMPROVEMENT_RULES.some(({ id }) => id === r))
        next.rule = rules as AnalysisFilters['rule']
        break
      }
      default: {
        const numeric = parseNumeric(value)
        ok = numeric !== null
        if (numeric)
          next[key as 'edges' | 'qt' | 'eo' | 'dr' | 'htr'] = numeric
      }
    }
    if (!ok) {
      invalid.push(whole)
      return whole
    }
    Object.assign(filters, next)
    return ' '
  })
  return { filters, rest: rest.replace(/\s+/g, ' ').trim(), invalid }
}

/** Remove the `key:value` filters with any of `keys` from a query. */
export function removeQueryFilters(query: string, keys: readonly string[]): string {
  return query
    .replace(/(?<!\S)([a-z]+):(?:"[^"]*"|\S+)/gi, (whole, key: string) => (keys.includes(key.toLowerCase()) ? ' ' : whole))
    .replace(/\s+/g, ' ')
    .trim()
}

/** Query keys of each search facet; `rzp` and `drm` are the same filter. */
export const FACET_FILTER_KEYS = {
  outcome: ['type'],
  rzp: ['rzp', 'drm'],
  arm: ['arm'],
  switch: ['switch'],
  eoNiss: ['eoniss'],
  subset: ['subset'],
  trigger: ['trigger'],
  improve: ['improve'],
} as const

export type SearchFacet = keyof typeof FACET_FILTER_KEYS

/** Whether any filter needs the step analysis (`user` alone does not). */
export function hasAnalysisFilters(filters: AnalysisFilters): boolean {
  return Object.keys(filters).some(key => key !== 'user')
}

/**
 * Parse a search query with optional double-quoted exact phrases.
 * Without quotes the whole query is one term.
 * With quotes, quoted segments are exact phrases; remaining text is split by whitespace.
 */
export function parseSearchQuery(query: string): SearchTerm[] {
  const trimmed = query.trim()
  if (!trimmed)
    return []

  if (!trimmed.includes('"'))
    return [{ value: trimmed, exact: false }]

  const terms: SearchTerm[] = []
  const regex = /"([^"]*)"|(\S+)/g
  let match: RegExpExecArray | null

  while ((match = regex.exec(trimmed)) !== null) {
    if (match[1] !== undefined) {
      if (match[1])
        terms.push({ value: match[1], exact: true })
    }
    else if (match[2]) {
      terms.push({ value: match[2], exact: false })
    }
  }

  return terms
}
