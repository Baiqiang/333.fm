export type AnalysisStepKind = 'seo' | 'drx' | 'htrx' | 'eo' | 'rzp' | 'dr' | 'htr' | 'finish' | 'other'

/**
 * How an improvement step changes the solution. Equal sequences: `replace` for the written identities, `halfNull` for
 * half of a sequence that does nothing, `blockySlice` for quarter turns around half turns.
 */
export type ImprovementMethod = 'slice' | 'replace' | 'leave' | 'halfNull' | 'blockySlice'

/** How the solution solves a slice left by the skeleton. */
export interface AnalysisInsert {
  /** One slice, or both of a double slice when their moves can't be told apart. */
  slices: string[]
  /** Moves added to the solution, negative when more cancel than are inserted. */
  moves: number
  method: 'slice' | 'blockyfish'
}

export interface AnalysisStep {
  kind: AnalysisStepKind
  normal: string
  inverse: string
  moves: number
  total: number
  label: string
  /** Moves cancelled with earlier steps: written `moves-cancelled/total`. */
  cancelled?: number
  /** Slice EO step: slice and axis, e.g. `E/FB`; unsolved finish: pieces left, e.g. `L3E`. */
  detail?: string
  /** Finish step that leaves pieces for insertions (e.g. L3E). */
  unsolved?: boolean
  /** Last step, leaving slices: how the submitted solution solves each, in order. */
  inserts?: AnalysisInsert[]
}

export interface SubmissionAnalysis {
  submissionId: number
  outcome: string
  inverted: boolean
  repaired: boolean
  niss: boolean
  eoAxis: string | null
  drAxis: string | null
  eoMoves: number | null
  drMoves: number | null
  htrMoves: number | null
  finalMoves: number | null
  drCorners: string | null
  drEdges: number | null
  drQt: number | null
  htrSubset: string | null
  htrGroup: string | null
  rzp: string | null
  arm: string | null
  drEoAxis: string | null
  switchStage: 'eo' | 'rzp' | 'both' | null
  eoSwitchDrm: string | null
  eoSwitchArm: string | null
  rzpSwitchDrm: string | null
  rzpSwitchArm: string | null
  drCaseId: number | null
  triggerKey: string | null
  trigger: { moves: string, setup: string, rzp?: string, side: 'normal' | 'inverse' } | null
  triggerLength: number | null
  drStepMoves: number | null
  optimalDr: number | null
  optimalHtr: number | null
  optimalHtrNiss: number | null
  optimalHtrFinish: number | null
  optimalDrFinish: number | null
  /** Shorter finish found leaving DR or cancelling into the skeleton (an upper bound). */
  optimalDrFinishFree: number | null
  /** Optimal DR from the user's EO, with NISS; `optimalDr` is from the RZP state, compared with `drStepMoves`. */
  optimalEoDr: number | null
  optimalSolutions: {
    dr?: string
    htr?: string
    htrNiss?: string
    htrFinish?: string
    /** One optimal finish per slice-equivalence class, `htrFinish` first; capped, `htrFinishClasses` counts all. */
    htrFinishAll?: string[]
    htrFinishClasses?: number
    drFinish?: string
    drFinishAll?: string[]
    drFinishClasses?: number
    drFinishFree?: string
  } | null
  /** `[...]` moves replaced through `[]->` in the comment, already applied to the steps. */
  replacements: { from: string, to: string }[] | null
  /** Shorter solution reached by inserting slice moves, leaving slices or replacing parts with equal sequences. */
  improvement: {
    solution: string
    moves: number
    originalMoves: number
    /**
     * `leave`: half turns replaced by fewer that leave `slices`, which the next steps insert (a blockyfish).
     * A step told together with others that make up for it is `replace`, with all of their `methods`.
     */
    steps: {
      method: ImprovementMethod
      methods?: ImprovementMethod[]
      /** Families of the equal sequences used, numbered in `IMPROVEMENT_RULES`. */
      rules?: string[]
      slices?: string[]
      from: string
      to: string
      moves: number
    }[]
  } | null
  steps: AnalysisStep[]
}

export interface AnalysisFacet {
  value: string
  count: number
}

/** Top values of a facet; `other` counts the values beyond them and `none` the solutions without a value. */
export interface AnalysisFacetList {
  items: AnalysisFacet[]
  other: number
  none: number
}

export interface AnalysisFacets {
  total: number
  /** Mean moves of the final solution and cumulative moves at EO / DR / HTR. */
  average: Record<'moves' | 'eo' | 'dr' | 'htr', number | null>
  outcome: AnalysisFacetList
  rzp: AnalysisFacetList
  arm: AnalysisFacetList
  switch: AnalysisFacet[]
  eoNiss: AnalysisFacet[]
  subset: AnalysisFacetList
  trigger: AnalysisFacetList
  /** By the moves that can be saved. */
  improve: AnalysisFacet[]
  /** Only with `distribution=1`. */
  distribution?: MoveDistribution
}

/** Counts per cumulative EO / DR / HTR moves, solution length and DR quarter turns. */
export type MoveDistribution = Record<'eo' | 'dr' | 'htr' | 'moves' | 'qt', { value: number, count: number }[]>

export const ANALYSIS_STEP_CLASSES: Record<AnalysisStepKind, string> = {
  seo: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/50 dark:text-cyan-200',
  drx: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  htrx: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/50 dark:text-fuchsia-200',
  eo: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200',
  rzp: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  dr: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200',
  htr: 'bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200',
  finish: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
  other: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
}

/** Format a step's moves with NISS parentheses, the shorter side first. */
export function formatAnalysisMoves(normal: string, inverse: string) {
  const count = (moves: string) => moves.split(' ').filter(Boolean).length
  const parts = [normal, inverse && `(${inverse})`]
  if (count(inverse) < count(normal))
    parts.reverse()
  return parts.filter(Boolean).join(' ')
}

const AXIS_LABELS: Record<string, string> = { UD: 'UD', FB: 'FB', RL: 'LR' }
const COMMENT_LABELS: Partial<Record<AnalysisStepKind, string>> = { drx: 'DR-Xs', htrx: 'HTR-Xs' }

/** Step comment as written in skeletons, e.g. `EO FB` or `DR LR`. */
export function analysisStepComment(kind: AnalysisStepKind, axis: string | null) {
  const label = COMMENT_LABELS[kind] ?? kind.toUpperCase()
  return axis && (kind === 'eo' || kind === 'dr') ? `${label} ${AXIS_LABELS[axis] ?? axis}` : label
}

const SLICE_AXES: Record<string, string> = { M: 'RL', E: 'UD', S: 'FB' }

/** Slices of a `LS (M)` or `DS (E+S)` leftover, null for other details. */
export function leftSlices(detail: string | undefined): string[] | null {
  const m = detail?.match(/^[LD]S \(([MES](?:\+[MES])?)\)$/)
  return m ? m[1].split('+') : null
}

/** Whether no leftover slice is the DR slice. */
export function slicesOffDR(slices: string[], drAxis: string | null) {
  return !!drAxis && slices.every(s => SLICE_AXES[s] !== drAxis)
}

export const OFF_DR_SLICE_CLASS = 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'

const SECOND_OFF_DR_SLICE_CLASS = 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200'

/** Inserts of a step with the total after each, colored by slice: the DR slice, then the other ones. */
export function analysisInserts(step: AnalysisStep, drAxis: string | null) {
  let { total } = step
  let offDR = 0
  return (step.inserts ?? []).map((insert) => {
    total += insert.moves
    return {
      ...insert,
      name: insert.slices.join('+'),
      count: `${insert.moves < 0 ? '' : '+'}${insert.moves}`,
      total,
      class: !slicesOffDR(insert.slices, drAxis)
        ? ANALYSIS_STEP_CLASSES.finish
        : offDR++ ? SECOND_OFF_DR_SLICE_CLASS : OFF_DR_SLICE_CLASS,
    }
  })
}

function quoteFilterValue(value: string) {
  return /\s/.test(value) ? `"${value}"` : value
}

/** Set or replace a `key:value` filter in a search query. */
export function setQueryFilter(query: string, key: string, value: string) {
  const rest = query.replace(new RegExp(`(?<!\\S)${key}:(?:"[^"]*"|\\S+)`, 'gi'), ' ').replace(/\s+/g, ' ').trim()
  return [rest, `${key}:${quoteFilterValue(value)}`].filter(Boolean).join(' ')
}

/** Search page link for submissions matching analysis filters. */
export function analysisSearchLink(key: string, value: string, more: Record<string, string> = {}) {
  const q = Object.entries({ [key]: value, ...more }).map(([k, v]) => `${k}:${quoteFilterValue(v)}`).join(' ')
  return { path: '/search', query: { mode: 'advanced', tab: 'submissions', q } }
}
