import { Algorithm, Cube } from 'insertionfinder'

import { type CubeAxis, describeDRCube, drCornerSubset } from './dr'
import { htrSubsetOf } from './htr-subset'
import type { Slice } from './leave-slice'
import { differsBySlices, type SliceInsert, sliceInserts } from './slice-insertion'

/**
 * Skeleton recognition: split a submission comment into `moves // label` lines, replay them on the
 * scramble (NISS-aware) and detect where EO, DR, HTR and the solved state are reached.
 * Labels are only used to locate steps and to cross-check the detected stages.
 */

export enum SkeletonStage {
  NONE,
  EO,
  DR,
  HTR,
  SOLVED,
}

export const SKELETON_OUTCOMES = [
  /** EO, DR and HTR as separate steps, solved by the skeleton. */
  'full',
  /** EO, DR and HTR as separate steps, pieces left for insertions. */
  'skeleton',
  /** A line labeled HTR keeps DR but leaves pieces for insertions. */
  'htr-pending',
  /** DR reached, no HTR step recognized after it (often an HTR the parser cannot follow). */
  'dr-finish',
  /** DR and HTR reached on the same line. */
  'dr-merged',
  /** Labels mention DR/HTR but the state never reaches DR. */
  'dr-unverified',
  /** Labels describe blocks (2x2x2, F2L, pairs, 3e…) before DR: only EO is identified. */
  'block-building',
  /** No DR step and no DR/HTR label. */
  'non-dr',
  /** No parsable move lines. */
  'no-moves',
  /** Move lines without any stage reached. */
  'no-stage',
] as const
export type SkeletonOutcome = typeof SKELETON_OUTCOMES[number]

/** Outcomes with EO and DR identified. */
export const DR_OUTCOMES: SkeletonOutcome[] = ['full', 'skeleton', 'htr-pending', 'dr-finish', 'dr-merged']

export type SkeletonStepKind = 'seo' | 'drx' | 'htrx' | 'eo' | 'rzp' | 'dr' | 'htr' | 'finish' | 'other'
export type SkeletonSide = 'normal' | 'inverse'

export interface SkeletonLine {
  raw: string
  /** Normalized moves of the line, inverse moves in parentheses. */
  moves: string
  label: string
  expected: SkeletonStage | null
  stage: SkeletonStage
  eo: CubeAxis[]
  dr: CubeAxis[]
  /** Moves this line adds on the normal / inverse scramble, rotations resolved. */
  normal: string[]
  inverse: string[]
}

export interface SkeletonBlock {
  lines: SkeletonLine[]
  reached: SkeletonStage
  /** Index of the line where each stage is first reached. */
  firstAt: Partial<Record<SkeletonStage, number>>
  /** Indexes of lines whose label expects a stage that is not reached. */
  mismatches: number[]
  /** The whole block was written on the inverse scramble without parentheses. */
  inverted: boolean
  /** `[]->` replacements applied to the comment for this block. */
  replacements?: SkeletonReplacement[]
}

export interface SkeletonStep {
  kind: SkeletonStepKind
  /** Indexes of the lines of the step. */
  lines: number[]
  normal: string[]
  inverse: string[]
  moves: number
  /** Skeleton length after the step. */
  total: number
  stage: SkeletonStage
  label: string
  /** Moves cancelled with earlier steps: written `moves-cancelled/total`. */
  cancelled?: number
  /** Slice EO step: slice and orientation axis, e.g. `E/FB`; unsolved finish: pieces left, e.g. `L3E`. */
  detail?: string
  /** Last step, leaving slices (`LS`, `DS`): how the submitted solution solves each. */
  inserts?: SliceInsert[]
}

export interface SkeletonTrigger {
  /**
   * Trigger as written (rotations resolved), from the first quarter turn breaking the DR axis; when
   * longer than `MAX_TRIGGER_LENGTH`, from the first such quarter turn leaving at most that many moves.
   */
  moves: string
  /** Trigger with the DR axis on UD, minimal under the symmetries keeping that axis. */
  key: string
  side: SkeletonSide
  length: number
  /** Moves between `rzp` and the trigger on the same line, keeping the DRM. */
  setup: string
  /** Leading moves of a long DR line split off as RZP, up to the last quarter turn before the trigger. */
  rzp: string
}

export interface SkeletonReplacement {
  from: string
  to: string
}

/** Longer DR lines are split into RZP + setup + trigger. */
export const MAX_TRIGGER_LENGTH = 5

export interface SkeletonAnalysis {
  outcome: SkeletonOutcome
  inverted: boolean
  /** Some moves were replaced by the submitted solution to fix typos. */
  repaired: boolean
  mismatches: string[]
  /** Moves of the submitted solution explained by the skeleton (prefix + inverse suffix). */
  matchScore: number
  solutionLength: number
  blockCount: number
  niss: boolean
  eoAxis: CubeAxis | null
  drAxis: CubeAxis | null
  lines: SkeletonLine[]
  steps: SkeletonStep[]
  eoMoves: number | null
  drMoves: number | null
  htrMoves: number | null
  totalMoves: number
  /** Raw DR subset, e.g. `4a2 4e`. */
  drSubset: string | null
  /** Corner case of the DR, e.g. `4a2`. */
  drCorners: string | null
  drEdges: number | null
  drQt: number | null
  /** Merged HTR subset, e.g. `4c3`, and its group, e.g. `4c`. */
  htrSubset: string | null
  htrGroup: string | null
  trigger: SkeletonTrigger | null
  /**
   * DRM/ARM after EO (`checkpoints.eo`) on the side the next step starts, or before the DR step when EO
   * is not on its own line.
   */
  drm: SkeletonDRM | null
  /** DRM/ARM of the trigger side state just before the DR step (`checkpoints.drStart`). */
  triggerDrm: SkeletonDRM | null
  /** NISS switches after EO and after RZP. */
  switches: SkeletonSwitch[]
  /** `[...]` moves replaced by a later `[]->...` line, already applied to the skeleton. */
  replacements: SkeletonReplacement[]
  /**
   * Skeletons in NISS notation after EO, before the DR line, after DR and after HTR. `drStart` is
   * `rzp` plus the DR line's moves on the side opposite to the trigger and the trigger's split-off RZP.
   */
  checkpoints: { eo?: string, rzp?: string, drStart?: string, dr?: string, htr?: string }
}

export interface SkeletonDRM extends DRMInfo {
  /** EO axis the DRM is measured with. */
  eoAxis: CubeAxis
  /** Side of the measured state (the trigger side). */
  side: SkeletonSide
}

export interface SkeletonSwitch extends SkeletonDRM {
  /** `eo`: the step after EO starts on the other side. `rzp`: the trigger is on the other side of RZP. */
  stage: 'eo' | 'rzp'
  /** Skeleton at the switch; the DRM/ARM is measured on the new side. */
  skeleton: string
}

// ---------------------------------------------------------------- moves

const FACE_NAMES = 'UDRLFB'
const SUFFIXES = ['', '', '2', '\'']

/** insertionfinder twist encoding: face * 4 + power, faces U D R L F B, power 1..3. */
function twistToString(t: number): string {
  return FACE_NAMES[t >> 2] + SUFFIXES[t & 3]
}

function stringToTwist(m: string): number {
  return (FACE_NAMES.indexOf(m[0]) << 2) | (m[1] === '2' ? 2 : m[1] === '\'' ? 3 : 1)
}

function invertTwist(t: number): number {
  return (t & ~3) | (4 - (t & 3))
}

const AXIS_OF_FACE: Record<string, CubeAxis> = { U: 'UD', D: 'UD', R: 'RL', L: 'RL', F: 'FB', B: 'FB' }

function isQuarterTurn(m: string) {
  return m[1] !== '2'
}

// ---------------------------------------------------------------- symmetries

interface Symmetry {
  /** Image of each face, indexed by `FACE_NAMES`. */
  perm: number[]
  mirror: boolean
}

function buildSymmetries(): Symmetry[] {
  const x = [5, 4, 2, 3, 0, 1]
  const y = [0, 1, 5, 4, 2, 3]
  const compose = (a: number[], b: number[]) => a.map(f => b[f])
  const rotations = new Map<string, number[]>([['0,1,2,3,4,5', [0, 1, 2, 3, 4, 5]]])
  let frontier = [...rotations.values()]
  while (frontier.length) {
    const next: number[][] = []
    for (const r of frontier) {
      for (const g of [x, y]) {
        const c = compose(r, g)
        if (!rotations.has(c.join(','))) {
          rotations.set(c.join(','), c)
          next.push(c)
        }
      }
    }
    frontier = next
  }
  const out: Symmetry[] = []
  for (const r of rotations.values()) {
    out.push({ perm: r, mirror: false })
    out.push({ perm: compose([0, 1, 3, 2, 4, 5], r), mirror: true })
  }
  return out
}

const SYMMETRIES = buildSymmetries()

function applySymmetry(moves: string[], sym: Symmetry): string[] {
  return moves.map((m) => {
    const face = FACE_NAMES[sym.perm[FACE_NAMES.indexOf(m[0])]]
    const suffix = m.slice(1)
    return face + (sym.mirror && suffix !== '2' ? (suffix === '' ? '\'' : '') : suffix)
  })
}

/** Symmetries mapping the DR axis to UD and the EO axis (when given) to FB. */
function frameSymmetries(drAxis: CubeAxis, eoAxis: CubeAxis | null): Symmetry[] {
  return SYMMETRIES.filter((sym) => {
    const image = (axis: CubeAxis) => AXIS_OF_FACE[FACE_NAMES[sym.perm[FACE_NAMES.indexOf(axis[0])]]]
    return image(drAxis) === 'UD' && (!eoAxis || image(eoAxis) === 'FB')
  })
}

/** Sort commuting moves on the same axis by face, so `D U` and `U D` compare equal. */
function sortCommuting(moves: string[]): string[] {
  const out = [...moves]
  for (let i = 0; i + 1 < out.length; i++) {
    const a = out[i]
    const b = out[i + 1]
    if (AXIS_OF_FACE[a[0]] === AXIS_OF_FACE[b[0]] && FACE_NAMES.indexOf(a[0]) > FACE_NAMES.indexOf(b[0])) {
      out[i] = b
      out[i + 1] = a
    }
  }
  return out
}

function moveOrder(m: string): number {
  return FACE_NAMES.indexOf(m[0]) * 3 + ['', '\'', '2'].indexOf(m.slice(1))
}

function compareMoves(a: string[], b: string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const d = moveOrder(a[i]) - moveOrder(b[i])
    if (d)
      return d
  }
  return a.length - b.length
}

/**
 * The direction of the final quarter turns doesn't matter for reaching DR (`R U2 R` and `R U2 R'` are the
 * same trigger), so quarter turns in the trailing block of commuting moves are written clockwise.
 */
function ignoreFinalDirection(moves: string[]): string[] {
  const out = [...moves]
  const axis = out.length ? AXIS_OF_FACE[out[out.length - 1][0]] : null
  for (let i = out.length - 1; i >= 0 && AXIS_OF_FACE[out[i][0]] === axis; i--) {
    if (isQuarterTurn(out[i]))
      out[i] = out[i][0]
  }
  return out
}

/** Canonical form of a DR trigger in the UD-DR / FB-EO frame. */
export function canonicalTrigger(moves: string[], drAxis: CubeAxis, eoAxis: CubeAxis | null): string {
  let best: string[] | null = null
  for (const sym of frameSymmetries(drAxis, eoAxis)) {
    const candidate = ignoreFinalDirection(sortCommuting(applySymmetry(moves, sym)))
    if (!best || compareMoves(candidate, best) < 0)
      best = candidate
  }
  return (best ?? moves).join(' ')
}

/**
 * Candidate keys of a user-typed trigger, in the canonical form of stored keys. The DR axis is unknown,
 * except that it differs from the axis of the first quarter turn, so each remaining axis gives a key.
 */
export function triggerQueryKeys(text: string): string[] {
  const moves = parseMoveText(text)
  if (!moves || /[()]/.test(moves))
    return []
  const alg = parseAlgorithm(moves)
  if (!alg)
    return []
  const list = alg.twists.map(twistToString)
  const first = list.find(isQuarterTurn)
  if (!first)
    return []
  const breaking = AXIS_OF_FACE[first[0]]
  const trigger = list.slice(list.indexOf(first))
  // Prefer the reading with the fewest quarter turns off the DR axis: `R U R'` is a UD trigger, not FB.
  const readings = (['UD', 'RL', 'FB'] as CubeAxis[])
    .filter(axis => axis !== breaking)
    .map(axis => ({ axis, offAxis: trigger.filter(m => isQuarterTurn(m) && AXIS_OF_FACE[m[0]] !== axis).length }))
  const fewest = Math.min(...readings.map(r => r.offAxis))
  const keys = readings.filter(r => r.offAxis === fewest).map(r => canonicalTrigger(trigger, r.axis, null))
  return [...new Set(keys)]
}

// ---------------------------------------------------------------- cube state

function parseAlgorithm(text: string): Algorithm | null {
  try {
    return new Algorithm(text)
  }
  catch {
    return null
  }
}

/** Linear move sequence of the state reached by `skeleton` (NISS notation) on `scramble`. */
function stateMoves(scramble: Algorithm, skeleton: Algorithm): string[] {
  return [
    ...[...skeleton.inverseTwists].reverse().map(t => twistToString(invertTwist(t))),
    ...scramble.twists.map(twistToString),
    ...skeleton.twists.map(twistToString),
  ]
}

export interface SkeletonFrame {
  drAxis: CubeAxis
  eoAxis: CubeAxis | null
}

/** Plain move sequence reaching the same state as `skeleton` (with NISS) on `scramble`, optionally re-framed. */
export function skeletonStateMoves(scramble: string, skeleton: string, frame?: SkeletonFrame): string[] | null {
  const s = parseAlgorithm(normalizeText(scramble))
  const k = parseAlgorithm(skeleton || '')
  if (!s || !k)
    return null
  const moves = stateMoves(s, k)
  if (!frame)
    return moves
  const sym = frameSymmetries(frame.drAxis, frame.eoAxis).find(x => !x.mirror)
  return sym ? applySymmetry(moves, sym) : null
}

/** Map moves found in the frame of `skeletonStateMoves` back to the original orientation. */
/** Moves rotated into `frame` (DR axis UD, EO axis FB); inverse of `unframeMoves`. */
export function frameMoves(moves: string[], frame: SkeletonFrame): string[] {
  const sym = frameSymmetries(frame.drAxis, frame.eoAxis).find(x => !x.mirror)
  return sym ? applySymmetry(moves, sym) : moves
}

export function unframeMoves(moves: string[], frame: SkeletonFrame): string[] {
  const sym = frameSymmetries(frame.drAxis, frame.eoAxis).find(x => !x.mirror)
  if (!sym)
    return moves
  const perm: number[] = []
  sym.perm.forEach((to, from) => perm[to] = from)
  return applySymmetry(moves, { ...sym, perm })
}

/**
 * Cube reached by `skeleton` on `scramble`. With a frame, the state is rotated so that the DR axis is UD
 * and the EO axis is FB. With `side: 'inverse'`, the inverse state (seen from the inverse scramble).
 */
export function skeletonCube(scramble: string, skeleton: string, frame?: SkeletonFrame, side: SkeletonSide = 'normal'): Cube | null {
  const moves = skeletonStateMoves(scramble, skeleton, frame)
  if (!moves)
    return null
  const cube = new Cube()
  for (const m of moves) cube.twist(stringToTwist(m))
  if (side === 'inverse')
    cube.inverse()
  return cube
}

interface StateInfo {
  stage: SkeletonStage
  eo: CubeAxis[]
  dr: CubeAxis[]
}

function stateOf(scramble: Algorithm, alg: Algorithm): StateInfo {
  const cube = new Cube()
  for (const m of stateMoves(scramble, alg)) cube.twist(stringToTwist(m))
  const eo = cube.getEdgeOrientationStatus()
  const dr = cube.getDominoReductionStatus()
  let stage = SkeletonStage.NONE
  if (cube.getBestPlacement().isSolved())
    stage = SkeletonStage.SOLVED
  else if (cube.isHalfTurnReductionSolved())
    stage = SkeletonStage.HTR
  else if (dr.length)
    stage = SkeletonStage.DR
  else if (eo.length)
    stage = SkeletonStage.EO
  return { stage, eo, dr }
}

// ---------------------------------------------------------------- text parsing

const SLICE_MAP: Record<string, string> = {
  'M': 'R L\' x\'',
  'M\'': 'R\' L x',
  'M2': 'R2 L2 x2',
  'E': 'U D\' y\'',
  'E\'': 'U\' D y',
  'E2': 'U2 D2 y2',
  'S': 'F\' B z',
  'S\'': 'F B\' z\'',
  'S2': 'F2 B2 z2',
}

const MOVE_RE = /(?:[URFDLB]w?|[urfdlb]|[MES]|[xyz])(?:2'?|'2?|3)?/y
/** Insertion markers, optionally numbered (`@1`, `#2`, `①`, `↑`). */
const MARKERS = /[@#%&$¥§↑↓←→⇐⇒]\d*|[\u2460-\u2473]|[[\]{},;.|<>~`_+"“”\\]/g
/** Markers attached to a move (`R^2`, `U*`) are dropped without splitting the move. */
const ATTACHED_MARKERS = /[\^*!]/g
/** Standalone insertion markers between moves (`^`, `^2`, `^'`). */
const LONE_MARKERS = /(?<=^|[\s()])[\^*!]\d*'?(?=$|[\s()])/g
const COUNTS = /\(\s*[\d\s/+\-=,.]*\)|\[\s*[\d\s/+\-=,.]*\]|(?:^|\s)(?=[/+\-]*\d)[\d/+\-]+(?=\s|$)/g
/** Emoji used as insertion markers, with skin tones and joined sequences (`👍🏽`, `🧑‍💻`). */
const EMOJI = /\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]*)*/gu
/** `(D2 B)'`: the prime of the last move written outside the parentheses, `(D2 B')`. */
const PRIMED_GROUP = /\(([^()]*[URFDLBw])\)'/g

/** A definition line naming its marker with a word in another script: `优势在我：U2 F' B L2 B' F`. */
const WORD_DEFINITION = /^[ \t]*((?:(?![\0-\x7F])[\p{L}\p{N}])+)[ \t]*(?:=|:|->|→)/gmu

/**
 * Emoji, and words defined and written elsewhere, are insertion markers: each distinct one is rewritten as its own
 * `§n` so that their definitions don't mix. Other words stay text.
 */
function namedMarkers(s: string): string {
  let n = 100
  const next = () => {
    while (s.includes(`§${n}`))
      n++
    return ` §${n++} `
  }
  const emoji = new Map<string, string>()
  for (const [e] of s.matchAll(EMOJI)) {
    const key = e.replace(/\uFE0F/g, '')
    if (!emoji.has(key))
      emoji.set(key, next())
  }
  s = s.replace(EMOJI, e => emoji.get(e.replace(/\uFE0F/g, ''))!)
  const words = [...new Set([...s.matchAll(WORD_DEFINITION)].map(m => m[1]))]
    .filter(word => s.split(word).length > 2)
    .sort((a, b) => b.length - a.length)
  for (const word of words)
    s = s.split(word).join(next())
  return s
}

/** Invisible characters pasted along with the text. U+200D stays: it joins emoji. */
const INVISIBLE = /[\u00AD\u200B\u200C\u200E\u200F\u202A-\u202E\u2060\uFEFF]/g
/** Other ways to write `//`: parallel signs, full-width slashes and backslashes. */
const LABEL_SEPARATOR = /[∥‖]|[／⁄∕]{2}|\\{2}/g

function normalizeText(s: string): string {
  return namedMarkers(s
    .replace(INVISIBLE, '')
    .replace(LABEL_SEPARATOR, '//')
    .replace(/／/g, '/')
    .replace(/[‘’`′´＇]/g, '\'')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/［/g, '[')
    .replace(/］/g, ']')
    .replace(/：/g, ':')
    .replace(/，/g, ',')
    .replace(/\u00A0/g, ' '))
}

function normalizeToken(t: string): string {
  let m = t.replace(/3$/, '\'').replace(/'2$/, '2').replace(/2'$/, '2')
  if (/^[urfdlb]/.test(m))
    m = `${m[0].toUpperCase()}w${m.slice(1)}`
  return SLICE_MAP[m] ?? m
}

/**
 * Normalized move text (moves may be written without spaces), or null when the text is not a pure
 * move sequence. A line holding only parentheses is kept: it opens or closes a multi-line inverse.
 */
function parseMoveText(text: string): string | null {
  const cleaned = text.replace(PRIMED_GROUP, '($1\')').replace(LONE_MARKERS, ' ').replace(COUNTS, ' ').replace(ATTACHED_MARKERS, '').replace(MARKERS, ' ').trim()
  if (!cleaned || !/[URFDLBMES()]/.test(cleaned))
    return null
  const out: string[] = []
  let i = 0
  while (i < cleaned.length) {
    const ch = cleaned[i]
    if (/\s/.test(ch)) {
      i++
    }
    else if (ch === '(' || ch === ')') {
      out.push(ch)
      i++
    }
    else {
      MOVE_RE.lastIndex = i
      const m = MOVE_RE.exec(cleaned)
      if (!m)
        return null
      out.push(normalizeToken(m[0]))
      i += m[0].length
    }
  }
  return out.join(' ')
}

function splitLabel(raw: string): [string, string] {
  let idx = raw.indexOf('//')
  if (idx >= 0)
    return [raw.slice(0, idx), raw.slice(idx + 2)]
  // A label in parentheses after the moves: `B' L F(4b2 2e)`, `D (eo)`.
  const trailing = /\(([^()]*[a-z][^()]*)\)\s*$/i.exec(raw)
  if (trailing && trailing.index > 0 && /[URFDLB]/.test(raw.slice(0, trailing.index))
    && (classifyLabel(trailing[1]) !== null || !parseMoveText(trailing[1])))
    return [raw.slice(0, trailing.index), trailing[1]]
  const stripped = raw.replace(COUNTS, m => ' '.repeat(m.length))
  idx = stripped.search(/\/|--/)
  if (idx >= 0)
    return [raw.slice(0, idx), raw.slice(idx + 1).replace(/^-/, '')]
  // Pieces left written right after the moves: `D2 R2)L3E (6/21)`.
  idx = raw.search(/(?<=[\s)'2])L[1-9][CEX](?![a-z])/)
  if (idx >= 0)
    return [raw.slice(0, idx), raw.slice(idx)]
  return [raw, '']
}

/** Slice EO (DR-Xs): the 4 edges of one slice share their orientation on one axis. */
const SEO_LABEL = /\bs-?eo\b|\bslice[\s-]*eo\b|\bslice[\s-]*edges?[\s-]*(?:eo|(?:mis)?oriented)\b/i
/** DR-Xs steps before DR: `rzp-Xs`, `DR-2s`, `DR-1s`, `DR-fe`, `pseudo DR`. */
const DRX_LABEL = /\b(?:dr|rzp)\s*-\s*(?:[1-3x]s|fe)\b|(?:^|\s)-[12]s\b|\bpseudo[\s-]*dr\b/i
/** `PDR`: a pseudo DR, or a step before DR (partial DR, RZP); `isPseudoDR` tells them apart. */
const PDR_LABEL = /\bp-?dr\b/i
/** HTR-Xs steps: `pseudo HTR`, `HTR-2s`. */
const HTRX_LABEL = /\bhtr\s*-\s*(?:[1-3x]s|fe)\b|\bpseudo[\s-]*htr\b/i

function classifyLabel(label: string): SkeletonStage | null {
  const l = label.toLowerCase()
  if (SEO_LABEL.test(l) || DRX_LABEL.test(l) || HTRX_LABEL.test(l))
    return null
  if (/\bhtr\b/.test(l))
    return SkeletonStage.HTR
  if (/\b(?:rzp|jzp|ar|arm|drm)\b/.test(l) && !/\bdr\b(?!\s*-)/.test(l))
    return null
  if (/\bdr\s*-\s*\d+\s*[ce]/.test(l))
    return null
  if (/\bdr\b|domino|\b\d+[abc]\d\b|\b\dc\d\b|\b\d+c\d+\b|^\d+\s*\+\s*\d+\b/.test(l))
    return SkeletonStage.DR
  if (/\beo\w*\b/.test(l))
    return SkeletonStage.EO
  if (/\b(?:finish|fin|solved?|done|final)\b/.test(l))
    return SkeletonStage.SOLVED
  return null
}

interface RawLine {
  raw: string
  moves: string
  label: string
  expected: SkeletonStage | null
}

/** `moves label` without a separator: the longest move prefix, when the rest reads as a step label. */
function splitUnmarkedLabel(text: string): [string, string] | null {
  const tokens = text.trim().split(/\s+/)
  for (let i = tokens.length - 1; i > 0; i--) {
    const moves = parseMoveText(tokens.slice(0, i).join(' '))
    const label = tokens.slice(i).join(' ')
    if (moves && classifyLabel(label) !== null)
      return [moves, label]
  }
  return null
}

/** `[]->`, `[ ] =`, `{} =`, `[]:`, `[...] -`: a definition of the moves replacing a `[...]` / `{...}` group. */
const REPLACEMENT = /([[{])\s*(?:\.{2,}|…)?\s*[\]}]\s*(?:->|→|=>|—>|=|:|-(?=\s))\s*/
/** A whole line written as `[moves]` after a bracketed group: the moves replacing that group. */
const BARE_REPLACEMENT = /^(\s*)\[([^[\]{}\n]*[URFDLB][^[\]{}\n]*)\]([^[\]{}\n]*)$/gm

function markBareReplacements(text: string): string {
  return text.replace(BARE_REPLACEMENT, (line: string, indent: string, moves: string, rest: string, offset: number) =>
    /\[[^[\]]*[URFDLB][^[\]]*\]/.test(text.slice(0, offset)) ? `${indent}[]->${moves}${rest.includes('//') ? '' : ' //'}${rest}` : line)
}

/**
 * Normal moves of a `[...]` group spanning lines, e.g. `[U (U B D) //EO\nB2 R]`, and what stays in place
 * (inverse groups, comments, line breaks). Null when a parenthesized group is cut by the brackets.
 */
function splitNormalMoves(content: string): { moves: string, rest: string } | null {
  const moves: string[] = []
  let rest = ''
  for (const line of content.split('\n')) {
    const comment = line.indexOf('//')
    const movePart = comment < 0 ? line : line.slice(0, comment)
    if (!/^[^()]*(?:\([^()]*\)[^()]*)*$/.test(movePart))
      return null
    moves.push(movePart.replace(/\([^()]*\)/g, ' '))
    rest += `${(movePart.match(/\([^()]*\)/g) ?? []).join(' ')} ${comment < 0 ? '' : line.slice(comment)}\n`
  }
  return { moves: moves.join(' ').replace(/\s+/g, ' ').trim(), rest: rest.slice(0, -1) }
}

const PLAIN_MOVE = /^(?:[URFDLB]w?|[urfdlbMESxyz])[2']?$/

/**
 * The definition line of `[...]` → `to`, written as the moves it adds at that point: `from⁻¹ to` (in parentheses
 * on the inverse side), e.g. `[D2 L] ... [] -> -` as `L' D2`. Only when the definition starts its line and the
 * group still ends its side there, so that the appended moves cancel into it; null otherwise.
 */
function lateReplacement(before: string, open: number, close: number, inverse: boolean, from: string, to: string): string | null {
  const defLine = before.lastIndexOf('\n') + 1
  const tokens = from.split(' ').filter(Boolean)
  if (defLine <= close || before.slice(defLine).trim() || /[()[\]{}]/.test(to) || !tokens.every(t => PLAIN_MOVE.test(t)))
    return null
  const between = before.slice(close + 1, defLine).split('\n').map(l => l.split('//')[0]).join('\n')
  let depth = inverse ? 1 : 0
  let side = ''
  for (const c of between) {
    if (c === '(')
      depth++
    else if (c === ')')
      depth--
    else if ((depth > 0) === inverse)
      side += c
    if (depth < 0 || depth > 1)
      return null
  }
  if (/[URFDLBMESurfdlbxyz]/.test(side))
    return null
  const moves = [...invertMoves(tokens), ...to.split(' ').filter(Boolean)].join(' ')
  return inverse ? `(${moves})` : moves
}

/**
 * A group opened on both sides and never closed, e.g. `(R) {R' F2 U2 R` then `(U' B2 U {R2 D2)`: it runs from each
 * opening bracket to the end of its side, one stretch of the solution `normal inverse⁻¹`. The replacement is written
 * on the side opened last. Returns the line adding the change on that side, `group⁻¹ to other-group`, which cancels
 * into the replaced solution. Null without exactly such a pair of brackets.
 */
function wrappedReplacement(before: string, openChar: string, to: string): { appended: string, replacement: SkeletonReplacement } | null {
  const defLine = before.lastIndexOf('\n') + 1
  if (before.slice(defLine).trim() || !to || /[()[\]{}]/.test(to))
    return null
  const clean = before.slice(0, defLine).split('\n').map(l => splitLabel(l)[0].replace(COUNTS, ' ')).join('\n')
  /** Position of the opening bracket on each side, -1 before it. */
  const opened: Record<SkeletonSide, number> = { normal: -1, inverse: -1 }
  const groups: Record<SkeletonSide, string> = { normal: '', inverse: '' }
  let depth = 0
  for (const [i, c] of [...clean].entries()) {
    const side: SkeletonSide = depth > 0 ? 'inverse' : 'normal'
    if (c === '(') {
      depth++
    }
    else if (c === ')') {
      depth--
    }
    else if (c === openChar) {
      if (opened[side] >= 0)
        return null
      opened[side] = i
    }
    else if (opened[side] >= 0) {
      groups[side] += c
    }
    if (depth < 0 || depth > 1)
      return null
  }
  if (opened.normal < 0 || opened.inverse < 0)
    return null
  const moves = (side: SkeletonSide) => parseMoveText(groups[side])?.split(' ').filter(Boolean) ?? null
  const normal = moves('normal')
  const inverse = moves('inverse')
  if (!normal || !inverse || [...normal, ...inverse].some(t => t === '(' || t === ')'))
    return null
  const side: SkeletonSide = opened.inverse > opened.normal ? 'inverse' : 'normal'
  const [own, other] = side === 'inverse' ? [inverse, normal] : [normal, inverse]
  const added = parseMoveText(to)
  if (!added)
    return null
  const change = [...invertMoves(own), added, ...other].join(' ')
  return {
    appended: side === 'inverse' ? `(${change})` : change,
    replacement: { from: `${normal.join(' ')} (${inverse.join(' ')})`, to: side === 'inverse' ? `(${to})` : to },
  }
}

/**
 * Apply `[]->moves` definitions: the moves replace the latest `[...]` (or `{...}`) group before the
 * definition. A group spanning lines starts and ends on the normal side; only its normal moves are replaced, at
 * the opening bracket. A parenthesized replacement of moves already inside parentheses loses its own parentheses. With
 * `branch`, the lines between the replaced group and the definition are dropped: later lines continue from the new moves.
 * With `late`, the lines before the definition stay as written and the definition line becomes the change, when possible.
 */
function applyReplacements(
  text: string,
  mode: 'in-place' | 'branch' | 'late' = 'in-place',
): { text: string, replacements: SkeletonReplacement[] } {
  const replacements: SkeletonReplacement[] = []
  for (let m = REPLACEMENT.exec(text); m; m = REPLACEMENT.exec(text)) {
    const [openChar, closeChar] = m[1] === '{' ? ['{', '}'] : ['[', ']']
    const after = m.index + m[0].length
    let end: number
    if (text[after] === '(') {
      const close = text.indexOf(')', after)
      end = close < 0 ? text.length : close + 1
    }
    else {
      const stops = [text.indexOf('\n', after), text.indexOf('//', after)].filter(i => i >= 0)
      end = stops.length ? Math.min(...stops) : text.length
    }
    let to = text.slice(after, end).replace(COUNTS, ' ').replace(/\s+/g, ' ').trim()
    // `[] -> -`: the group is deleted.
    const deleted = /^[-–—∅]$/.test(to)
    if (deleted)
      to = ''
    const before = text.slice(0, m.index)
    let open = before.lastIndexOf(openChar)
    let close = -1
    let split: { moves: string, rest: string } | null = null
    while (open >= 0) {
      close = before.indexOf(closeChar, open)
      const content = before.slice(open + 1, close)
      split = close > open && content.includes('\n') ? splitNormalMoves(content) : null
      if (close > open && /[URFDLBMES]/.test(split ? split.moves : content) && (split || !content.includes('\n')))
        break
      open = open > 0 ? before.lastIndexOf(openChar, open - 1) : -1
    }
    const wrapped = open < 0 && !before.includes(closeChar) ? wrappedReplacement(before, openChar, to) : null
    if (wrapped) {
      replacements.push(wrapped.replacement)
      const defLine = before.lastIndexOf('\n') + 1
      text = `${before.slice(0, defLine)}${wrapped.appended} ${text.slice(end)}`
      continue
    }
    if (open < 0 || (!to && !deleted)) {
      text = before + text.slice(end)
      continue
    }
    const lineStart = before.lastIndexOf('\n', open) + 1
    const prefix = before.slice(lineStart, open)
    const inverse = (prefix.match(/\(/g)?.length ?? 0) > (prefix.match(/\)/g)?.length ?? 0)
    if (split && inverse) {
      text = before + text.slice(end)
      continue
    }
    const from = split ? split.moves : before.slice(open + 1, close).replace(/\s+/g, ' ').trim()
    const appended = mode === 'late' ? lateReplacement(before, open, close, inverse, from, to) : null
    if (appended !== null) {
      replacements.push({ from, to })
      const defLine = before.lastIndexOf('\n') + 1
      text = `${before.slice(0, open)} ${before.slice(open + 1, close)} ${before.slice(close + 1, defLine)}${appended} ${text.slice(end)}`
      continue
    }
    if (split) {
      replacements.push({ from: split.moves, to })
      text = `${before.slice(0, open)} ${to} ${split.rest}${before.slice(close + 1)}${text.slice(end)}`
      continue
    }
    replacements.push({ from, to })
    if (inverse && /^\([^()]*\)$/.test(to))
      to = to.slice(1, -1).trim()
    const lineEnd = before.indexOf('\n', close)
    const defLine = before.lastIndexOf('\n') + 1
    const kept = mode === 'branch' && lineEnd >= 0 && defLine > close
      ? `${before.slice(close + 1, lineEnd)}\n${before.slice(defLine)}`
      : before.slice(close + 1)
    text = `${before.slice(0, open)} ${to} ${kept}${text.slice(end)}`
  }
  const tidy = (moves: string) => moves.replace(/[{}]/g, ' ').replace(/\s+/g, ' ').trim()
  return { text, replacements: replacements.map(r => ({ from: tidy(r.from), to: tidy(r.to) })) }
}

/** Insertion or notation definitions, `@ = ...`, `*: ...`, `^ = w`: they don't end the skeleton above. */
const DEFINITION = /^\s*[@#%&$¥§↑↓←→⇐⇒^*~!\u2460-\u2473]\d*\s*(?:=|:|->|→)/
/** Arrows standing alone between moves are insertion markers, not `a → b` definitions. */
const LONE_ARROWS = /(?<=^|[\s()])[←→⇐⇒]\d*(?=$|[\s()])/g

/** `null` ends a block; `'skip'` (a comment-only line) does not; `'blank'` ends it unless blocks are merged. */
function splitLines(text: string): (RawLine | 'skip' | 'blank' | null)[] {
  return text
    .split(/\r?\n/)
    .map((raw) => {
      if (!raw.trim())
        return 'blank'
      const [movePart, labelPart] = splitLabel(raw)
      let label = labelPart.trim()
      if (SEO_LABEL.test(label) && !/[A-Z]/i.test(movePart.replace(COUNTS, '')))
        return { raw: raw.trim(), moves: '', label, expected: null }
      if (!movePart.trim() && label)
        return 'skip'
      if (DEFINITION.test(movePart) || REPLACEMENT.test(movePart))
        return 'skip'
      if (/[=:]|->|→/.test(movePart.replace(LONE_ARROWS, ' ')))
        return null
      let moves = parseMoveText(movePart)
      if (!moves && !label) {
        const split = splitUnmarkedLabel(movePart)
        if (split)
          [moves, label] = split
      }
      if (!moves)
        return null
      return { raw: raw.trim(), moves, label, expected: label ? classifyLabel(label) : null }
    })
}

/** Swap normal and inverse sides: `a (b) c` → `(a) b (c)`. */
function invertSides(moves: string): string {
  const swapped = moves.replace(/[()]/g, c => (c === '(' ? ')' : '('))
  return /[A-Z]/i.test(moves) ? `( ${swapped} )` : swapped
}

function closeParens(text: string): string {
  const open = (text.match(/\(/g)?.length ?? 0) - (text.match(/\)/g)?.length ?? 0)
  return open > 0 ? `${text}${' )'.repeat(open)}` : text
}

function replayBlock(scramble: Algorithm, group: RawLine[], invert: boolean): SkeletonBlock | null {
  const lines: SkeletonLine[] = []
  let prefix = ''
  let prevN = 0
  let prevI = 0
  for (const l of group) {
    const moves = invert ? invertSides(l.moves) : l.moves
    prefix = `${prefix} ${moves}`
    if (!/[A-Z]/i.test(moves) && !SEO_LABEL.test(l.label))
      continue
    const alg = parseAlgorithm(closeParens(prefix))
    if (!alg)
      return null
    const state = stateOf(scramble, alg)
    lines.push({
      raw: l.raw,
      moves,
      label: l.label,
      expected: l.expected,
      stage: state.stage,
      eo: state.eo,
      dr: state.dr,
      normal: alg.twists.slice(prevN).map(twistToString),
      inverse: alg.inverseTwists.slice(prevI).map(twistToString),
    })
    prevN = alg.twists.length
    prevI = alg.inverseTwists.length
  }
  return lines.length ? blockOf(lines, invert) : null
}

function blockOf(lines: SkeletonLine[], invert: boolean): SkeletonBlock {
  const firstAt: Partial<Record<SkeletonStage, number>> = {}
  lines.forEach((l, i) => {
    for (let s = SkeletonStage.EO; s <= l.stage; s++) {
      if (firstAt[s] === undefined)
        firstAt[s] = i
    }
  })
  // `PDR 6/10 4b2` names the DR case without claiming that DR is reached.
  const mismatches = lines.flatMap((l, i) => (l.expected !== null && l.stage < l.expected && !PDR_LABEL.test(l.label) ? [i] : []))
  return { lines, reached: Math.max(...lines.map(l => l.stage)), firstAt, mismatches, inverted: invert }
}

function bestReplay(scramble: Algorithm, group: RawLine[], replacements: SkeletonReplacement[] = []): SkeletonBlock | null {
  const normal = replayBlock(scramble, group, false)
  if (!normal)
    return null
  if (!normal.mismatches.length && normal.reached >= SkeletonStage.DR)
    return { ...normal, replacements }
  const inverted = replayBlock(scramble, group, true)
  const better = inverted
    && (inverted.mismatches.length < normal.mismatches.length
      || (inverted.mismatches.length === normal.mismatches.length && inverted.reached > normal.reached))
  return { ...(better ? inverted : normal), replacements }
}

const MIN_RESTATED_LENGTH = 12

/** Lines written as one sequence of normal moves: the normal moves, then the inverse moves undone. */
function linearMoves(lines: RawLine[]): string[] {
  const alg = parseAlgorithm(closeParens(lines.map(l => l.moves).join(' ')))
  return alg ? sortParallel(cancelMoves([...alg.twists.map(twistToString), ...invertMoves(alg.inverseTwists.map(twistToString))])) : []
}

/**
 * The whole solution written after its skeleton: a long line starting with the moves of the first line, or
 * repeating the skeleton as one sequence, with moves inserted at one place at most.
 */
function restatesSkeleton(group: RawLine[], line: RawLine): boolean {
  if (group.length < 2)
    return false
  const moves = line.moves.split(' ').filter(t => t !== '(' && t !== ')')
  if (moves.length < MIN_RESTATED_LENGTH)
    return false
  const first = group[0].moves.split(' ')
  if (!/[()]/.test(group[0].moves) && first.length >= 3 && first.every((m, i) => moves[i] === m))
    return true
  const skeleton = linearMoves(group)
  const whole = linearMoves([line])
  if (skeleton.length < MIN_RESTATED_LENGTH || whole.length < skeleton.length)
    return false
  let start = 0
  while (start < skeleton.length && skeleton[start] === whole[start]) start++
  let end = 0
  while (end < skeleton.length - start && skeleton[skeleton.length - 1 - end] === whole[whole.length - 1 - end]) end++
  return start + end === skeleton.length
}

/** Groups of consecutive move lines; with `acrossBlankLines`, only text lines separate them. */
function groupLines(text: string, acrossBlankLines = false): RawLine[][] {
  const groups: RawLine[][] = []
  let cur: RawLine[] = []
  for (const l of splitLines(text)) {
    if (l === 'skip' || (l === 'blank' && acrossBlankLines))
      continue
    if (l && l !== 'blank') {
      if (restatesSkeleton(cur, l)) {
        groups.push(cur)
        cur = []
      }
      cur.push(l)
    }
    else if (cur.length) {
      groups.push(cur)
      cur = []
    }
  }
  if (cur.length)
    groups.push(cur)
  return groups
}

interface CandidateGroup {
  lines: RawLine[]
  replacements: SkeletonReplacement[]
  /** Joined across blank lines: only kept when no line loses the stage reached before it. */
  merged: boolean
}

const MARKER_DEFINITION = /^[ \t]*([@#%&$¥§↑↓←→⇐⇒^*~!\u2460-\u2473]\d*)\s*(?:=|:|->|→)\s*([^\n]*)$/m

/**
 * Apply `@ = moves` definitions at the markers written before them, and `^ = w` to the moves the marker is
 * attached to (`U^'` → `Uw'`). Definitions that are not a plain move sequence are dropped.
 */
function applyDefinitions(text: string): string {
  for (let m = MARKER_DEFINITION.exec(text); m; m = MARKER_DEFINITION.exec(text)) {
    const before = text.slice(0, m.index)
    const after = text.slice(m.index + m[0].length)
    const marker = m[1].replace(/[\^*$]/g, c => `\\${c}`)
    const body = splitLabel(m[2])[0].replace(COUNTS, ' ').trim()
    const wide = /^w(?:ide)?$/i.test(body)
    const moves = !wide && !/[[\]{},:]/.test(body) ? parseMoveText(body) : null
    let replaced = before
    if (wide)
      replaced = before.replace(new RegExp(`([URFDLB])${marker}`, 'g'), '$1w')
    else if (moves && !/[()]/.test(moves))
      replaced = before.replace(new RegExp(`${marker}(?!\\d)`, 'g'), ` ${moves} `)
    text = `${replaced}${after}`
  }
  return text
}

/**
 * `block`, read with definitions applied, has a definition written between its lines, and the lines after it go
 * past the stage reached before it: the moves defined belong to an earlier step, not to insertions in the finish.
 */
function definedInside(comment: string, block: SkeletonBlock): boolean {
  const written = markBareReplacements(normalizeText(comment))
  const definitions = written.split(/\r?\n/).map(r => MARKER_DEFINITION.test(r))
  const rows = applyDefinitions(written).split(/\r?\n/).map(r => r.trim())
  const raws = block.lines.map(l => l.raw)
  for (let first = rows.lastIndexOf(raws[0]); first >= 0; first = first ? rows.lastIndexOf(raws[0], first - 1) : -1) {
    const at = [first]
    for (const raw of raws.slice(1)) {
      const next = rows.indexOf(raw, at[at.length - 1] + 1)
      if (next < 0)
        break
      at.push(next)
    }
    if (at.length < raws.length)
      continue
    return definitions.some((isDefinition, row) => {
      const split = at.findIndex(r => r > row)
      return isDefinition && split > 0
        && Math.max(...block.lines.slice(split).map(l => l.stage)) > Math.max(...block.lines.slice(0, split).map(l => l.stage))
    })
  }
  return false
}

const BRACKET_GROUP = /\[[^[\]\n]*[URFDLB][^[\]\n]*\]/

/**
 * Readings with `[]->` added before the line after a `[...]` group that has no definition of its own: the line
 * written as the moves replacing the group. Kept only when it matches the solution better than the text as written.
 */
function implicitReplacements(text: string): string[] {
  const rows = text.split('\n')
  const out: string[] = []
  rows.forEach((row, i) => {
    if (!BRACKET_GROUP.test(row.split('//')[0]) || rows.slice(i + 1).some(r => /^\s*\[/.test(r) && REPLACEMENT.test(r)))
      return
    const j = rows.findIndex((r, k) => k > i && r.trim())
    const next = rows[j]
    if (j < 0 || /[[\]]/.test(next) || REPLACEMENT.test(next) || DEFINITION.test(next) || !parseMoveText(splitLabel(next)[0]))
      return
    out.push([...rows.slice(0, j), `[]->${next.trimStart()}`, ...rows.slice(j + 1)].join('\n'))
  })
  return out
}

/** `remove normal`, `删除逆序`: the moves written so far on one side are dropped, later lines continue without them. */
const SIDE_REMOVAL = /^\s*(?:(?:remove|delete|drop|scrap|discard|undo|cancel)\s+(?:the\s+|all\s+)?(normal|regular|inverse|inv)(?:\s+(?:moves?|side|part|scramble))?|(?:删除|删掉|去掉|去除|移除|丢掉|不要)(?:所有|全部)?(正序|正向|正面|逆序|逆向|反向)(?:部分)?)\s*[.!。！]?\s*$/i

/**
 * Readings applying a side removal: the block above loses its moves on that side (lines left without moves are
 * dropped; from the first line that lost moves, the stages labeled no longer hold) and is joined to the lines after
 * the directive.
 */
function sideRemovals(text: string): string[] {
  const rows = text.split('\n')
  const out: string[] = []
  rows.forEach((row, i) => {
    const m = SIDE_REMOVAL.exec(row)
    if (!m)
      return
    const inverse = /^(?:inv|inverse|逆序|逆向|反向)$/i.test(m[1] ?? m[2])
    let start = i
    while (start > 0 && !rows[start - 1].trim()) start--
    const end = start
    while (start > 0 && rows[start - 1].trim()) start--
    let next = i + 1
    while (next < rows.length && !rows[next].trim()) next++
    const kept: string[] = []
    let changed = false
    for (const r of rows.slice(start, end)) {
      const [movePart, label] = splitLabel(r)
      if (!/^[^()]*(?:\([^()]*\)[^()]*)*$/.test(movePart))
        return
      const groups = movePart.match(/\([^()]*\)/g) ?? []
      const outside = movePart.replace(/\([^()]*\)/g, ' ')
      const left = inverse ? outside : groups.join(' ')
      const removed = inverse ? groups.join(' ') : outside
      changed ||= /[URFDLB]/.test(removed.replace(COUNTS, ' '))
      if (/[URFDLB]/.test(left))
        kept.push(changed || !label.trim() ? left.trim() : `${left.trim()} //${label}`)
    }
    out.push([...rows.slice(0, start), ...kept, ...rows.slice(next)].join('\n'))
  })
  return out
}

/**
 * Line groups of the comment as written, with `[]->` replacements applied in place and as a branch. Each is
 * split at blank lines and merged across them. Earlier candidates win ties, so the text as written comes first.
 * With `defined`, the reading with marker definitions applied, if they change anything.
 */
function candidateGroups(comment: string, defined = false): CandidateGroup[] {
  const written = markBareReplacements(normalizeText(comment))
  const text = defined ? applyDefinitions(written) : written
  if (defined && text === written)
    return []
  const readings: { text: string, replacements: SkeletonReplacement[] }[] = []
  for (const base of [text, ...sideRemovals(text)]) {
    readings.push({ text: base, replacements: [] })
    if (REPLACEMENT.test(base))
      readings.push(applyReplacements(base, 'late'), applyReplacements(base), applyReplacements(base, 'branch'))
    for (const implicit of implicitReplacements(base))
      readings.push(applyReplacements(implicit))
  }
  const seen = new Set<string>()
  const out: CandidateGroup[] = []
  for (const acrossBlankLines of [false, true]) {
    for (const r of readings) {
      for (const lines of groupLines(r.text, acrossBlankLines)) {
        const key = lines.map(l => `${l.moves}|${l.label}`).join('\n')
        if (seen.has(key))
          continue
        seen.add(key)
        out.push({ lines, replacements: r.replacements, merged: acrossBlankLines })
      }
    }
  }
  return out
}

function monotonic(block: SkeletonBlock): boolean {
  return block.lines.every((l, i) => i === 0 || l.stage >= block.lines[i - 1].stage)
}

function replayCandidates(scramble: Algorithm, comment: string, defined = false): SkeletonBlock[] {
  return candidateGroups(comment, defined)
    .map(group => {
      const block = bestReplay(scramble, group.lines, group.replacements)
      return block && (!group.merged || monotonic(block)) ? block : null
    })
    .filter((b): b is SkeletonBlock => b !== null)
}

const MAX_EXTENSION = 4
/** A rewritten line keeps at least this many leading moves of the line it replaces. */
const MIN_REWRITE_PREFIX = 2

function sharedPrefixMoves(a: string, b: string): number {
  const x = a.split(' ')
  const y = b.split(' ')
  let i = 0
  while (i < x.length && i < y.length && x[i] === y[i]) i++
  return x.slice(0, i).filter(t => t !== '(' && t !== ')').length
}

/**
 * Earlier lines spliced before a block whose first line extends or rewrites one of them, e.g. an `extend:` block
 * rewriting the DR line as `F2 U D B R2 U` after the EO line of the block above. Rewrites (only the leading
 * moves are kept) are often variants found later, so they must match the solution better than `minRewriteScore`.
 */
function extensionCandidates(scramble: Algorithm, comment: string, solution: readonly string[], minRewriteScore: number): SkeletonBlock[] {
  const groups = candidateGroups(comment)
  const tokens = (l: RawLine) => ` ${l.moves} `
  const out: SkeletonBlock[] = []
  for (const g of groups) {
    for (const e of groups) {
      e.lines.forEach((l, k) => {
        const extra = g.lines[0].moves.split(' ').length - l.moves.split(' ').length
        const extends_ = extra > 0 && extra <= MAX_EXTENSION && tokens(g.lines[0]).includes(tokens(l))
        const rewrites = !extends_ && e !== g && g.lines.length > 1 && mentionsDR(g.lines[0].label)
          && sharedPrefixMoves(g.lines[0].moves, l.moves) >= MIN_REWRITE_PREFIX
        if (k === 0 || (!extends_ && !rewrites))
          return
        const block = bestReplay(scramble, [...e.lines.slice(0, k), ...g.lines], g.replacements)
        // Repeating the line as written (`var used:` and the DR line again) only has to match as well.
        const minScore = g.lines[0].moves === l.moves ? minRewriteScore : minRewriteScore + 1
        if (block && monotonic(block) && (!rewrites || matchScore(block, solution) >= minScore))
          out.push(block)
      })
    }
  }
  return out
}

export function parseSkeletonBlocks(scramble: string, comment: string): SkeletonBlock[] {
  const s = parseAlgorithm(normalizeText(scramble))
  if (!s)
    return []
  return replayCandidates(s, comment)
}

// ---------------------------------------------------------------- matching the submitted solution

function blockAlgorithm(block: SkeletonBlock): Algorithm | null {
  return parseAlgorithm(closeParens(block.lines.map(l => l.moves).join(' ')))
}

/** Parallel moves in face order: `F B` and `B F` compare equal. */
function sortParallel(moves: readonly string[]): string[] {
  const out = [...moves]
  for (let i = 1; i < out.length; i++) {
    for (let j = i; j > 0 && AXIS_OF_FACE[out[j][0]] === AXIS_OF_FACE[out[j - 1][0]]
      && FACE_NAMES.indexOf(out[j][0]) < FACE_NAMES.indexOf(out[j - 1][0]); j--)
      [out[j - 1], out[j]] = [out[j], out[j - 1]]
  }
  return out
}

/**
 * The block is the solution up to the order of parallel moves, and goes through at least three stages: the
 * solution restated on one or two lines is not a skeleton.
 */
function isSolution(block: SkeletonBlock, solution: readonly string[]): boolean {
  if (block.lines.filter((l, i) => l.stage > (i ? block.lines[i - 1].stage : 0)).length < 3)
    return false
  const tail = block.lines.flatMap(l => l.inverse).map(m => twistToString(invertTwist(stringToTwist(m)))).reverse()
  const moves = sortParallel(cancelMoves([...block.lines.flatMap(l => l.normal), ...tail]))
  const sorted = sortParallel(solution)
  return moves.length === sorted.length && moves.every((m, i) => m === sorted[i])
}

/** Moves matching the start (normal moves) and the end (inverse moves) of the solution, in any parallel order. */
function matchScore(block: SkeletonBlock, solution: readonly string[]): number {
  const invert = (m: string) => twistToString(invertTwist(stringToTwist(m)))
  const normal = sortParallel(cancelMoves(block.lines.flatMap(l => l.normal)))
  const tail = sortParallel(cancelMoves(block.lines.flatMap(l => l.inverse)).map(invert))
  const start = sortParallel(solution)
  const end = sortParallel([...solution].reverse())
  let p = 0
  while (p < normal.length && p < start.length && normal[p] === start[p]) p++
  let s = 0
  while (s < tail.length && s < end.length - p && tail[s] === end[s]) s++
  return p + s
}

function parseSolution(solution: string): string[] | null {
  const text = normalizeText(solution)
    .split(/\r?\n/)
    .map(l => splitLabel(l)[0])
    .join(' ')
  const moves = parseMoveText(text)
  const alg = moves ? parseAlgorithm(moves) : null
  if (!alg)
    return null
  return [
    ...alg.twists.map(twistToString),
    ...[...alg.inverseTwists].reverse().map(t => twistToString(invertTwist(t))),
  ]
}

/** `b` repeats the lines of `a` and goes on without losing the stage reached. */
function continues(a: SkeletonBlock, b: SkeletonBlock): boolean {
  const text = (l: SkeletonLine) => `${l.normal.join(' ')}|${l.inverse.join(' ')}`
  return b.lines.length > a.lines.length
    && a.lines.every((l, i) => text(l) === text(b.lines[i]))
    && b.lines[b.lines.length - 1].stage >= a.lines[a.lines.length - 1].stage
}

/**
 * The multi-step block that best matches the submitted solution; ties go to the earliest block reaching
 * the highest stage. Single-line blocks are usually the pasted final solution and only win when alone.
 */
function pickMain(blocks: SkeletonBlock[], solution: readonly string[] | null): SkeletonBlock | null {
  let best: SkeletonBlock | null = null
  let bestKey = [-1, -1, -1, -1]
  for (const b of blocks) {
    const labeled = b.lines.filter(l => l.expected !== null).length
    const isSkeleton = b.lines.length >= 3 || (b.lines.length === 2 && labeled > 0) ? 1 : 0
    const exact = solution && isSolution(b, solution) ? 1 : 0
    const key = [exact, isSkeleton, solution ? matchScore(b, solution) : 0, b.reached]
    const diff = key.findIndex((v, i) => v !== bestKey[i])
    if ((diff >= 0 && key[diff] > bestKey[diff]) || (diff < 0 && best && continues(best, b))) {
      best = b
      bestKey = key
    }
  }
  return best
}

const MAX_TYPOS_PER_SIDE = 2

const MIN_REPAIR_SUPPORT = 3

/**
 * Replace mistyped moves with the submitted solution: compare the normal moves with the solution prefix and the
 * inverse moves with its suffix line by line, up to two substitutions per side. Repairs may stop at a line that
 * differs more (insertions or later edits), but only after a few matching moves confirm the alignment. The fewest
 * leading repairs leaving the fewest mismatches win: moves cancelled in the solution also look mistyped.
 */
function repairBlock(scramble: Algorithm, block: SkeletonBlock, solution: readonly string[]): SkeletonBlock | null {
  const tail = [...solution].reverse().map(m => twistToString(invertTwist(stringToTwist(m))))
  /** Repaired lines in order, as `[index, moves]`. */
  const fix = (lines: string[][], target: readonly string[]) => {
    const repairs: [number, string[]][] = []
    let pos = 0
    let diffs = 0
    let support = 0
    for (const [i, moves] of lines.entries()) {
      const segment = target.slice(pos, pos + moves.length)
      const d = moves.filter((m, j) => m !== segment[j]).length
      if (d && (segment.length < moves.length || diffs + d > MAX_TYPOS_PER_SIDE)) {
        if (support < MIN_REPAIR_SUPPORT && i > 1)
          return []
        break
      }
      moves.forEach((m, j) => support = m === segment[j] ? support + 1 : 0)
      if (d)
        repairs.push([i, segment])
      diffs += d
      pos += moves.length
    }
    return repairs
  }
  const prefixes = (repairs: [number, string[]][]) => [new Map<number, string[]>(), ...repairs.map((_, n) => new Map(repairs.slice(0, n + 1)))]
  const normal = prefixes(fix(block.lines.map(l => l.normal), solution))
  const inverse = prefixes(fix(block.lines.map(l => l.inverse), tail))
  let best: SkeletonBlock | null = null
  let bestRepairs = Infinity
  for (const n of normal) {
    for (const inv of inverse) {
      const count = n.size + inv.size
      if (!count)
        continue
      const group: RawLine[] = block.lines.map((l, i) => {
        const parts = [...(n.get(i) ?? l.normal)]
        const li = inv.get(i) ?? l.inverse
        if (li.length)
          parts.push(`( ${li.join(' ')} )`)
        return { raw: l.raw, moves: parts.join(' '), label: l.label, expected: l.expected }
      })
      const repaired = replayBlock(scramble, group, false)
      if (!repaired || (!monotonic(repaired) && monotonic(block)))
        continue
      const fewer = repaired.mismatches.length - (best ?? block).mismatches.length
      if (fewer < 0 || (best && fewer === 0 && count < bestRepairs)) {
        best = repaired
        bestRepairs = count
      }
    }
  }
  return best
}

const MAX_BOUNDARY_SHIFT = 3

/**
 * Lines split a few moves early: a line short of its label reaches it with the first moves of the next line, e.g.
 * `... B' L F (DR)` / `L2 R' F L2 ... (HTR)` where DR needs `L2 R'`. Only lines without NISS.
 */
function shiftBoundaries(scramble: Algorithm, block: SkeletonBlock): SkeletonBlock | null {
  let group: RawLine[] = block.lines.map(l => ({ raw: l.raw, moves: l.moves, label: l.label, expected: l.expected }))
  let current = block
  for (const i of block.mismatches) {
    const next = group[i + 1]?.moves.split(' ') ?? []
    if (/[()]/.test(group[i].moves))
      continue
    for (let k = 1; k <= Math.min(MAX_BOUNDARY_SHIFT, next.length - 1) && !/[()]/.test(next[k - 1]); k++) {
      const trial = group.map(l => ({ ...l }))
      trial[i].moves = `${trial[i].moves} ${next.slice(0, k).join(' ')}`
      trial[i + 1].moves = next.slice(k).join(' ')
      const replayed = replayBlock(scramble, trial, false)
      if (replayed && !replayed.mismatches.includes(i) && replayed.mismatches.length < current.mismatches.length) {
        group = trial
        current = replayed
        break
      }
    }
  }
  return current === block ? null : current
}

// ---------------------------------------------------------------- analysis

const BLOCK_LABEL = /\b(?:[123]x[123]x[123]|[123]{3}|x*-?cross|f2l|pairs?|\d+p|sq|squares?|blocks?|[zv]ls|l[345][ce]|[35][ce]|all\s+(?:but|edges|corners)|leaving|slots?|bars?|comm)\b/i

/** DR vocabulary in a label; block locations such as "2x2x3 on DR" or "F2L-1p on D-BR" don't count. */
function mentionsDR(label: string): boolean {
  const l = label.toLowerCase().replace(/\bon\s+\S+/g, '')
  return /\b(?:rzp|jzp|arm?|drm|htr)\b/.test(l) || classifyLabel(l) === SkeletonStage.DR
}

/** Unlabeled EO reached only after this many moves is a coincidence, not an EO step. */
const MAX_UNLABELED_EO = 10

function credibleEO(block: SkeletonBlock): boolean {
  const eo = block.firstAt[SkeletonStage.EO]
  if (eo === undefined)
    return true
  const moves = block.lines.slice(0, eo + 1).reduce((n, l) => n + l.normal.length + l.inverse.length, 0)
  const { firstAt } = block
  // DR and HTR reached on separate later lines: the DR method, with EO written together with the DR.
  // A CFOP last layer (OLL to DR, PLL to solved) doesn't count.
  const htr = firstAt[SkeletonStage.HTR]
  if (firstAt[SkeletonStage.DR] !== undefined && htr !== undefined && htr > firstAt[SkeletonStage.DR]! && block.lines[htr].stage === SkeletonStage.HTR)
    return true
  return moves <= MAX_UNLABELED_EO || block.lines.some(l =>
    l.expected === SkeletonStage.EO || mentionsDR(l.label) || SEO_LABEL.test(l.label) || DRX_LABEL.test(l.label))
}

function outcomeOf(block: SkeletonBlock | null): SkeletonOutcome {
  if (!block)
    return 'no-moves'
  const { firstAt, lines } = block
  const dr = firstAt[SkeletonStage.DR]
  if (lines.some((l, i) => (dr === undefined || i <= dr) && BLOCK_LABEL.test(l.label)) && !lines.some(l => mentionsDR(l.label)))
    return 'block-building'
  if (!credibleEO(block))
    return 'no-stage'
  const drLabeled = lines.some(l => l.expected === SkeletonStage.DR || l.expected === SkeletonStage.HTR
    || DRX_LABEL.test(l.label) || HTRX_LABEL.test(l.label))
  if (dr === undefined || (lines[dr].stage === SkeletonStage.SOLVED && !drLabeled)) {
    if (drLabeled)
      return 'dr-unverified'
    return firstAt[SkeletonStage.EO] === undefined ? 'no-stage' : 'non-dr'
  }
  const htr = firstAt[SkeletonStage.HTR]
  if (htr === dr)
    return 'dr-merged'
  if (htr !== undefined)
    return block.reached === SkeletonStage.SOLVED ? 'full' : 'skeleton'
  if (lines.some((l, i) => i > dr && l.expected === SkeletonStage.HTR))
    return 'htr-pending'
  return 'dr-finish'
}

/**
 * Index of the line ending the HTR step: HTR reached, or a later line labeled HTR.
 * A line solving straight from DR is a DR finish, not an HTR step.
 */
function htrLineOf(block: SkeletonBlock, dr: number): number | undefined {
  const htr = block.firstAt[SkeletonStage.HTR]
  const line = htr !== undefined ? block.lines[htr] : undefined
  if (htr !== undefined && htr > dr && (line!.stage === SkeletonStage.HTR || line!.expected === SkeletonStage.HTR))
    return htr
  const labeled = block.lines.findIndex((l, i) => i > dr && l.expected === SkeletonStage.HTR)
  return labeled >= 0 ? labeled : undefined
}

/** Quarter turns of a slice; the directions don't matter, half turns keep DR. */
const SLICE_TURNS = ['U D', 'R L', 'F B']

/** Whether one or two slice turns, on either side, bring the state after `lines` to DR. */
function isPseudoDR(scramble: string, lines: SkeletonLine[]): boolean {
  const normal = lines.flatMap(l => l.normal)
  const inverse = lines.flatMap(l => l.inverse)
  const reachesDR = (onNormal: string[], onInverse: string[]) =>
    !!skeletonCube(scramble, joinSkeleton([...normal, ...onNormal], [...inverse, ...onInverse]))?.getDominoReductionStatus().length
  return !reachesDR([], []) && SLICE_TURNS.some(a =>
    reachesDR([a], []) || reachesDR([], [a])
    || SLICE_TURNS.some(b => reachesDR([a, b], []) || reachesDR([], [a, b]) || reachesDR([a], [b])))
}

/** With `seo`, the index of the slice EO line: the lines up to DR are DR-Xs steps instead of EO and RZP. */
function lineKinds(scramble: string, block: SkeletonBlock, outcome: SkeletonOutcome, seo?: number): SkeletonStepKind[] {
  const eo = credibleEO(block) ? block.firstAt[SkeletonStage.EO] : undefined
  const hasDR = DR_OUTCOMES.includes(outcome)
  const dr = hasDR ? block.firstAt[SkeletonStage.DR]! : undefined
  const htr = dr !== undefined && outcome !== 'dr-merged' ? htrLineOf(block, dr) : undefined
  const drx = block.lines.findIndex((l, i) => dr !== undefined && i < dr
    && (DRX_LABEL.test(l.label) || (PDR_LABEL.test(l.label) && isPseudoDR(scramble, block.lines.slice(0, i + 1)))))
  const htrx = block.lines.findIndex((l, i) => dr !== undefined && i !== dr && (htr === undefined || i < htr) && HTRX_LABEL.test(l.label))
  return block.lines.map((l, i) => {
    if (seo !== undefined) {
      if (i <= seo)
        return 'seo'
    }
    else if (eo === undefined) {
      return 'other'
    }
    else if (i < eo || (i === eo && i !== dr)) {
      return 'eo'
    }
    if (dr === undefined)
      return 'other'
    if (htrx >= 0 && i >= htrx && i !== dr && (htr === undefined || i < htr) && (i < dr || htrx > dr))
      return 'htrx'
    if (i < dr)
      return seo !== undefined || (drx >= 0 && i >= drx) ? 'drx' : 'rzp'
    if (i === dr)
      return (drx >= 0 || htrx >= 0) && l.stage === SkeletonStage.SOLVED ? 'finish' : 'dr'
    if (htr !== undefined && i <= htr)
      return 'htr'
    return 'finish'
  })
}

function buildSteps(block: SkeletonBlock, kinds: SkeletonStepKind[]): SkeletonStep[] {
  const steps: SkeletonStep[] = []
  let total = 0
  block.lines.forEach((l, i) => {
    let step: SkeletonStep | undefined = steps[steps.length - 1]
    if (!step || step.kind !== kinds[i]) {
      step = { kind: kinds[i], lines: [], normal: [], inverse: [], moves: 0, total: 0, stage: l.stage, label: '' }
      steps.push(step)
    }
    step.lines.push(i)
    step.normal.push(...l.normal)
    step.inverse.push(...l.inverse)
    step.moves += l.normal.length + l.inverse.length
    total += l.normal.length + l.inverse.length
    step.total = total
    step.stage = l.stage
    step.label = [step.label, l.label].filter(Boolean).join(' / ')
  })
  return steps
}

const FACE_AXIS: Record<string, number> = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 }

/** Move count after cancelling same-face moves, also across opposite faces (`R L R'` → `L`). */
export function cancelledLength(moves: string[]): number {
  return cancelMoves(moves).length
}

function cancelMoves(moves: string[]): string[] {
  const stack: { face: string, turns: number }[] = []
  for (const move of moves) {
    const m = /^([URFDLB])(2|')?$/.exec(move)
    if (!m) {
      stack.push({ face: move, turns: 0 })
      continue
    }
    const face = m[1]
    const turns = m[2] === '2' ? 2 : m[2] ? 3 : 1
    let j = stack.length - 1
    while (j >= 0 && stack[j].face !== face && FACE_AXIS[stack[j].face] === FACE_AXIS[face])
      j--
    if (j >= 0 && stack[j].face === face) {
      stack[j].turns = (stack[j].turns + turns) % 4
      if (!stack[j].turns)
        stack.splice(j, 1)
    }
    else {
      stack.push({ face, turns })
    }
  }
  return stack.map(s => (s.turns ? s.face + ['', '', '2', "'"][s.turns] : s.face))
}

function invertMoves(moves: string[]): string[] {
  return moves.map(m => (m.endsWith('2') ? m : m.endsWith("'") ? m.slice(0, -1) : `${m}'`)).reverse()
}

/**
 * Totals after cancellation between steps; `cancelled` counts the moves a step cancels with earlier ones.
 * The solution is `normal inverse⁻¹`, so once solved, or at a finish ending the skeleton with pieces left (`LS`, `L3E`) or slices inserted later,
 * the end of the normal moves cancels with the inverse; `joined` is the whole skeleton as such a sequence.
 */
function applyCancellation(steps: SkeletonStep[], joined: string[]) {
  const normal: string[] = []
  const inverse: string[] = []
  let total = 0
  for (const [i, step] of steps.entries()) {
    normal.push(...step.normal)
    inverse.push(...step.inverse)
    const last = i === steps.length - 1
    let next = cancelledLength(normal) + cancelledLength(inverse)
    if (last && (step.kind === 'finish' || step.inserts))
      next = cancelledLength(joined)
    else if (step.stage === SkeletonStage.SOLVED)
      next = cancelledLength([...normal, ...invertMoves(inverse)])
    const cancelled = total + step.moves - next
    if (cancelled > 0)
      step.cancelled = cancelled
    else
      delete step.cancelled
    step.total = next
    total = next
  }
}

function joinSkeleton(normal: string[], inverse: string[]): string {
  return [...normal, ...(inverse.length ? ['(', ...inverse, ')'] : [])].join(' ')
}

function skeletonText(lines: SkeletonLine[]): string {
  return joinSkeleton(lines.flatMap(l => l.normal), lines.flatMap(l => l.inverse))
}

const SLICE_AXES: Record<string, CubeAxis> = { E: 'UD', S: 'FB', M: 'RL' }
const AXES: CubeAxis[] = ['UD', 'RL', 'FB']

/** Axis written in a label (`FB`, `F/B`, `U/D`, …). */
function labelAxis(label: string): CubeAxis | null {
  const m = /\b([UDFBRL])\/?([UDFBRL])\b/i.exec(label)
  const faces = m ? `${m[1]}${m[2]}`.toUpperCase() : ''
  return AXES.find(a => faces.length === 2 && a.includes(faces[0]) && a.includes(faces[1]) && faces[0] !== faces[1]) ?? null
}

/**
 * Slice EO line before DR (`index` -1 when only DR-Xs steps are written), verified on the side the solve continues from (NISS does not keep partial EO):
 * all 4 edges of the slice are oriented, or all misoriented, on the axis. Prefers the slice and axis written
 * in the label, e.g. `E/FB sEO`.
 */
function sliceEO(scramble: string, block: SkeletonBlock, dr: number | undefined): { index: number, detail: string | null } | null {
  const { lines } = block
  const index = lines.findIndex(l => SEO_LABEL.test(l.label))
  if (index < 0 || (dr !== undefined && index >= dr)) {
    // DR-Xs written without the slice EO step: no EO before DR, and DR-Xs labels on the lines before it,
    // or no stage labels at all (`1S`, or nothing).
    const before = dr !== undefined ? lines.slice(0, dr) : []
    const drx = before.length > 0 && block.firstAt[SkeletonStage.EO] === dr
      && (before.some(l => DRX_LABEL.test(l.label)) || before.every(l => l.expected === null && !BLOCK_LABEL.test(l.label)))
    return drx ? { index: -1, detail: null } : null
  }
  const next = lines.slice(index + 1).find(l => l.normal.length || l.inverse.length)
  const side = next ? firstSide(next) : lastSide(lines[index])
  const skeleton = skeletonText(lines.slice(0, index + 1))
  const found: { slice: string, axis: CubeAxis }[] = []
  for (const axis of AXES) {
    const drAxis = AXES.find(a => a !== axis)!
    // Rotated so that `axis` is FB (the orientation bit) and `drAxis` is UD.
    const cube = skeletonCube(scramble, skeleton, { drAxis, eoAxis: axis }, side)
    if (!cube)
      return null
    const edges = cube.getRawEdges()
    for (const [slice, normal] of Object.entries(SLICE_AXES)) {
      const pieces = normal === drAxis ? [8, 9, 10, 11] : normal === axis ? [1, 3, 5, 7] : [0, 2, 4, 6]
      if (new Set(pieces.map(p => edges[p] & 1)).size === 1)
        found.push({ slice, axis })
    }
  }
  const label = lines[index].label
  const slice = /\b([ESM])\b/.exec(label)?.[1]
  const axis = labelAxis(label)
  const best = found.find(f => f.slice === slice && f.axis === axis)
    ?? found.find(f => f.slice === slice || f.axis === axis)
    ?? found[0]
  return best ? { index, detail: `${best.slice}/${best.axis}` } : null
}

/** Moves of a line in written order, with their side; null when the text doesn't map onto the parsed moves. */
function orderedMoves(line: SkeletonLine): { move: string, side: SkeletonSide }[] | null {
  const result: { move: string, side: SkeletonSide }[] = []
  const next = { normal: 0, inverse: 0 }
  let side: SkeletonSide = 'normal'
  for (const token of line.moves.replace(/[()]/g, ' $& ').split(/\s+/).filter(Boolean)) {
    if (token === '(' || token === ')') {
      side = token === '(' ? 'inverse' : 'normal'
      continue
    }
    const move = line[side][next[side]++]
    if (move === undefined)
      return null
    result.push({ move, side })
  }
  return next.normal === line.normal.length && next.inverse === line.inverse.length ? result : null
}

function movesText(moves: { move: string, side: SkeletonSide }[]): string {
  return moves.map((m, i) => {
    const open = m.side === 'inverse' && moves[i - 1]?.side !== 'inverse' ? '( ' : ''
    const close = m.side === 'inverse' && moves[i + 1]?.side !== 'inverse' ? ' )' : ''
    return `${open}${m.move}${close}`
  }).join(' ')
}

/**
 * EO first reached on the DR line, after unlabeled lines mixing both sides: the moves of one side alone solve EO
 * (`(B F2 D2 R) D L'` / `R2 D2 R U' R'`: EO `D L' R2 D2 R U'`). Rewrites the lines up to DR as the shortest such
 * EO, then the remaining moves in written order. Lines on one side before DR stay DR-Xs steps.
 */
function splitEOBySide(scramble: string, block: SkeletonBlock): SkeletonBlock | null {
  const { lines, firstAt } = block
  const dr = firstAt[SkeletonStage.DR]
  if (!dr || firstAt[SkeletonStage.EO] !== dr)
    return null
  const before = lines.slice(0, dr)
  if (!before.every(l => l.expected === null && !BLOCK_LABEL.test(l.label) && !DRX_LABEL.test(l.label))
    || !before.some(l => l.normal.length) || !before.some(l => l.inverse.length))
    return null
  const ordered = lines.slice(0, dr + 1).map(orderedMoves)
  if (ordered.some(m => !m))
    return null
  const moves = ordered.flat() as { move: string, side: SkeletonSide }[]
  const drLine = lines[dr]
  let best: { side: SkeletonSide, count: number } | null = null
  for (const side of ['normal', 'inverse'] as SkeletonSide[]) {
    const own = moves.filter(m => m.side === side).map(m => m.move)
    for (let count = 1; count < own.length && (!best || count < best.count); count++) {
      const prefix = own.slice(0, count)
      const eo = skeletonCube(scramble, side === 'normal' ? prefix.join(' ') : `( ${prefix.join(' ')} )`)?.getEdgeOrientationStatus() ?? []
      if (eo.some(a => drLine.eo.includes(a) && drLine.dr.some(d => d !== a))) {
        best = { side, count }
        break
      }
    }
  }
  if (!best)
    return null
  let taken = 0
  const eoMoves: typeof moves = []
  const rest: typeof moves = []
  for (const m of moves) {
    if (m.side === best.side && taken < best.count) {
      eoMoves.push(m)
      taken++
    }
    else {
      rest.push(m)
    }
  }
  const eoText = movesText(eoMoves)
  const eoLine = replayLine(scramble, '', eoText, { ...lines[0], label: before.map(l => l.label).filter(Boolean).join(' / '), expected: null })
  const newDR = replayLine(scramble, eoText, movesText(rest), drLine)
  if (!eoLine || !newDR || eoLine.stage !== SkeletonStage.EO || newDR.stage !== drLine.stage)
    return null
  return { ...blockOf([eoLine, newDR, ...lines.slice(dr + 1)], block.inverted), replacements: block.replacements }
}

/** A line with the moves `text`, written after the skeleton `prefix`, keeping the text and label of `source`. */
function replayLine(scramble: string, prefix: string, text: string, source: SkeletonLine): SkeletonLine | null {
  const s = parseAlgorithm(normalizeText(scramble))
  const alg = parseAlgorithm(closeParens(`${prefix} ${text}`))
  const own = parseAlgorithm(closeParens(text))
  if (!s || !alg || !own)
    return null
  const state = stateOf(s, alg)
  return {
    raw: source.raw,
    moves: text,
    label: source.label,
    expected: source.expected,
    stage: state.stage,
    eo: state.eo,
    dr: state.dr,
    normal: own.twists.map(twistToString),
    inverse: own.inverseTwists.map(twistToString),
  }
}

/** Quarter turns of the faces of `axis` are the only moves changing the edge orientation on it. */
function flipsEO(move: string, axis: CubeAxis): boolean {
  return axis.includes(move[0]) && isQuarterTurn(move)
}

/** EO and DR axes as `analyzeSkeleton` reports them, from the EO line and the DR line. */
function stepAxes(eoLine: SkeletonLine, drLine: SkeletonLine): { eoAxis: CubeAxis | null, drAxis: CubeAxis } {
  const candidates = eoLine.eo
  const drAxis = drLine.dr.find(a => !(candidates.length === 1 && candidates[0] === a)) ?? drLine.dr[0]
  return { eoAxis: candidates.find(a => a !== drAxis) ?? null, drAxis }
}

/**
 * EO ends with the last quarter turn, in written order, of the faces of its axis (`D L' R2 D2 R U' R'` on UD: EO
 * `D L' R2 D2 R U'`): the moves after it on the EO line are split off as a line of their own, an RZP step. Without
 * such a move the scramble already has the EO: an empty EO line is inserted before the lines.
 */
function trimEOTail(scramble: string, block: SkeletonBlock): SkeletonBlock | null {
  const { lines, firstAt } = block
  const eo = firstAt[SkeletonStage.EO]
  const dr = firstAt[SkeletonStage.DR]
  if (eo === undefined || dr === undefined || eo >= dr || !DR_OUTCOMES.includes(outcomeOf(block))
    || lines.some(l => SEO_LABEL.test(l.label)))
    return null
  const { eoAxis } = stepAxes(lines[eo], lines[dr])
  if (!eoAxis)
    return null
  const ordered = lines.slice(0, eo + 1).map(orderedMoves)
  if (ordered.some(m => !m))
    return null
  const lastFlip = (moves: { move: string }[]) => moves.reduce((last, x, i) => (flipsEO(x.move, eoAxis) ? i : last), -1)
  let k = ordered.length - 1
  while (k >= 0 && lastFlip(ordered[k]!) < 0) k--
  const empty: SkeletonLine = { ...lines[0], raw: '', moves: '', label: '', expected: null, normal: [], inverse: [] }
  if (k < 0) {
    const none = replayLine(scramble, '', '', empty)
    return none?.eo.includes(eoAxis) ? { ...blockOf([none, ...lines], block.inverted), replacements: block.replacements } : null
  }
  const moves = ordered[k]!
  const cut = lastFlip(moves) + 1
  if (cut === moves.length)
    return null
  const prefix = skeletonText(lines.slice(0, k))
  const headText = movesText(moves.slice(0, cut))
  const head = replayLine(scramble, prefix, headText, lines[k])
  const tail = replayLine(scramble, `${prefix} ${headText}`, movesText(moves.slice(cut)), { ...empty, raw: lines[k].raw })
  if (!head?.eo.includes(eoAxis) || !tail)
    return null
  return { ...blockOf([...lines.slice(0, k), head, tail, ...lines.slice(k + 1)], block.inverted), replacements: block.replacements }
}

const MAX_LEFT_PIECES = 5
const SLICE_EDGES: [Slice, number[]][] = [['M', [0, 2, 4, 6]], ['E', [8, 9, 10, 11]], ['S', [1, 3, 5, 7]]]

/** Slices with unsolved edges, null unless each is a 3-cycle or two swaps of unflipped edges within the slice. */
function unsolvedSlices(rawEdges: number[]): Slice[] | null {
  const slices: Slice[] = []
  for (const [slice, pieces] of SLICE_EDGES) {
    const targets = pieces.map(p => rawEdges[p])
    if (targets.some(e => e & 1 || !pieces.includes(e >> 1)))
      return null
    const target = (p: number) => rawEdges[p] >> 1
    const left = pieces.filter(p => target(p) !== p)
    if (!left.length)
      continue
    if (left.length !== 3 && !(left.length === 4 && left.every(p => target(target(p)) === p)))
      return null
    slices.push(slice)
  }
  return slices
}

/** The slice whose centers alone are half a turn off, by `cube.placement` (y2, x2 and z2). */
const HALF_TURNED_CENTERS: Record<number, Slice> = { 2: 'E', 8: 'M', 10: 'S' }

/** The one or two slices a skeleton leaves with everything else solved, null for any other state. */
function slicesLeft(scramble: string, skeleton: string): Slice[] | null {
  const cube = skeletonCube(scramble, skeleton)?.getBestPlacement()
  const slices = cube && !cube.getCornerStatus().length ? unsolvedSlices(cube.getRawEdges()) : null
  if (slices && !slices.length && HALF_TURNED_CENTERS[cube!.placement])
    return [HALF_TURNED_CENTERS[cube!.placement]]
  return slices?.length === 1 || slices?.length === 2 ? slices : null
}

/** How the solution solves the slices left by the skeleton, null when the skeleton leaves anything else. */
function insertsOf(scramble: string, lines: SkeletonLine[], solution: readonly string[], drAxis: CubeAxis | null): SliceInsert[] | null {
  const slices = slicesLeft(scramble, skeletonText(lines))
  if (!slices)
    return null
  const { moves: skeleton, inverse } = linearSkeleton(scramble, lines)
  // Seen from the inverse side the skeleton ends on, like the slices left above.
  const left = (moves: string[]) => slicesLeft(scramble, joinSkeleton([...moves, ...inverse], inverse))
  return sliceInserts(skeleton, solution, slices, drAxis, left)
}

let placementRotations: Map<number, string> | null = null

/** A rotation of the whole cube for each `cube.placement`. */
function rotationOf(placement: number): string {
  if (!placementRotations) {
    placementRotations = new Map()
    for (const a of ['', 'x', 'x2', 'x\'', 'z', 'z\'']) {
      for (const b of ['', 'y', 'y2', 'y\'']) {
        const cube = new Cube()
        cube.twist(new Algorithm(`${a} ${b}`))
        placementRotations.set(cube.placement, `${a} ${b}`.trim())
      }
    }
  }
  return placementRotations.get(placement) ?? ''
}

function rotatedMoves(rotation: string, moves: string[]): string[] {
  const alg = new Algorithm(`${rotation} ${moves.join(' ')}`)
  alg.clearFlags(0)
  return alg.twists.map(twistToString)
}

/**
 * The skeleton as one sequence of moves: the normal moves, then the inverse moves undone. When the centers are off,
 * the pieces only fit with the cube turned between the two sides, so the inverse moves are turned along.
 */
function linearSkeleton(scramble: string, lines: SkeletonLine[]): { moves: string[], inverse: string[] } {
  const normal = lines.flatMap(l => l.normal)
  const inverse = lines.flatMap(l => l.inverse)
  const placement = inverse.length ? skeletonCube(scramble, skeletonText(lines))?.getBestPlacement().placement : 0
  if (placement) {
    const rotation = rotationOf(placement)
    for (const r of [rotation, rotation.split(' ').reverse().map(t => (t.endsWith('2') ? t : t.endsWith('\'') ? t[0] : `${t}'`)).join(' ')]) {
      const turned = rotatedMoves(r, inverse)
      const moves = [...normal, ...invertMoves(turned)]
      if (!skeletonCube(scramble, moves.join(' '))?.getBestPlacement().getCornerStatus().length)
        return { moves, inverse: turned }
    }
  }
  return { moves: [...normal, ...invertMoves(inverse)], inverse }
}

const MAX_TURNED_LINE = 6

/** Same line with moves on the opposite faces or, for quarter turns, in the other direction; the closest ones first. */
function turnedLines(line: SkeletonLine): SkeletonLine[] {
  const written = orderedMoves(line)
  if (!written || written.length > MAX_TURNED_LINE)
    return []
  const options = written.map(({ move }) => {
    const faces = [move[0], FACE_NAMES[FACE_NAMES.indexOf(move[0]) ^ 1]]
    return faces.flatMap(f => (isQuarterTurn(move) ? [f, `${f}'`] : [`${f}2`]))
  })
  const changes = (moves: string[]) => moves.filter((m, i) => m !== written[i].move).length
  return options
    .reduce<string[][]>((all, o) => all.flatMap(x => o.map(m => [...x, m])), [[]])
    .sort((a, b) => changes(a) - changes(b))
    .map((moves) => {
      const turned = moves.map((move, i) => ({ move, side: written[i].side }))
      const on = (side: SkeletonSide) => turned.filter(m => m.side === side).map(m => m.move)
      return { ...line, moves: movesText(turned), normal: on('normal'), inverse: on('inverse') }
    })
}

/**
 * Reading of a comment with `[]->` replacements that only insert slice moves (or a blockyfish) into a skeleton leaving
 * slices: the skeleton as written before them. When its DR line was typed for another orientation, so that the moves
 * replaced later don't fit the solution, the line is corrected (`repaired`).
 */
function insertedSliceReading(
  scramble: Algorithm,
  scrambleText: string,
  main: SkeletonBlock,
  blocks: SkeletonBlock[],
  solution: readonly string[],
): { block: SkeletonBlock, repaired: boolean } | null {
  const prefixes = blocks
    .filter(b => !b.replacements?.length)
    .flatMap(b => b.lines.map((_, i) => blockOf(b.lines.slice(0, i + 1), b.inverted)).reverse())
    .filter(b => b.lines.length > 1 && DR_OUTCOMES.includes(outcomeOf(b)) && monotonic(b) && !b.mismatches.length)
  for (const block of prefixes) {
    if (insertsOf(scrambleText, block.lines, solution, null))
      return { block, repaired: false }
  }
  // The skeleton with the replacements applied already leaves slices: they changed an earlier step.
  if (insertsOf(scrambleText, main.lines, solution, null))
    return null
  for (const block of prefixes) {
    const dr = block.firstAt[SkeletonStage.DR]!
    if (dr === block.lines.length - 1 || block.lines[block.lines.length - 1].stage < SkeletonStage.HTR)
      continue
    for (const turned of turnedLines(block.lines[dr])) {
      const lines = block.lines.map((l, i) => (i === dr ? turned : l))
      if (!differsBySlices(linearSkeleton(scrambleText, lines).moves, solution) || !insertsOf(scrambleText, lines, solution, null))
        continue
      const replayed = replayBlock(scramble, lines, false)
      if (replayed && !replayed.mismatches.length && replayed.lines.every((l, i) => l.stage === block.lines[i].stage))
        return { block: { ...replayed, inverted: block.inverted }, repaired: true }
    }
  }
  return null
}

/**
 * Pieces a skeleton leaves: `LS (M)` when corners are solved and the unsolved edges form a 3-cycle or two swaps within
 * one slice (centers may be off) or only its centers are off by a half turn, `DS (E+S)` when they do so within each of two slices, otherwise `L3C`, `L4E`, `L2E2E` (two edge swaps), `L4X` (2 corners and 2 edges),
 * `L3C2E`; null with more than 5 corners or edges.
 */
function leftPieces(scramble: string, skeleton: string): string | null {
  const state = skeletonCube(scramble, skeleton)
  if (!state)
    return null
  const cube = state.getBestPlacement()
  const edgeStatus = cube.getEdgeStatus()
  const edgeShape = edgeStatus.every(e => !e.flip) ? edgeStatus.map(e => e.length).sort().join() : ''
  const slices = slicesLeft(scramble, skeleton)
  if (slices)
    return `${slices.length === 1 ? 'LS' : 'DS'} (${slices.join('+')})`
  if (cube.getCenterCycles() > 0)
    return null
  const corners = cube.getCornerStatus().reduce((n, c) => n + c.length, 0)
  const edges = edgeStatus.reduce((n, e) => n + e.length, 0)
  if ((!corners && !edges) || corners > MAX_LEFT_PIECES || edges > MAX_LEFT_PIECES)
    return null
  if (corners === 2 && edges === 2)
    return 'L4X'
  if (!corners && edgeShape === '2,2')
    return 'L2E2E'
  return `L${corners ? `${corners}C` : ''}${edges ? `${edges}E` : ''}`
}

/** DRM/ARM of a skeleton state, measured with an EO axis orthogonal to the DR axis (preferring `eoAxis`). */
function measureDRM(
  scramble: string,
  skeleton: string,
  drAxis: CubeAxis,
  eoAxis: CubeAxis | null,
  side: SkeletonSide,
): SkeletonDRM | null {
  const state = skeletonCube(scramble, skeleton)
  if (!state)
    return null
  const solved = state.getEdgeOrientationStatus()
  const axis = [eoAxis, ...(['UD', 'RL', 'FB'] as CubeAxis[])]
    .find((a): a is CubeAxis => !!a && a !== drAxis && solved.includes(a))
  const cube = axis && skeletonCube(scramble, skeleton, { drAxis, eoAxis: axis }, side)
  return axis && cube ? { ...drmOf(cube), eoAxis: axis, side } : null
}

/** Side of the first move written on a line. */
function firstSide(line: SkeletonLine): SkeletonSide {
  if (!line.inverse.length)
    return 'normal'
  if (!line.normal.length)
    return 'inverse'
  return line.moves.trim().startsWith('(') ? 'inverse' : 'normal'
}

/**
 * NISS switches before the DR trigger, with the DRM/ARM seen from the new side at that moment: after EO
 * (the next line starts on the other side) and after RZP (the trigger follows moves on the other side,
 * either on RZP lines or earlier on the DR line).
 */
function nissSwitches(
  scramble: string,
  lines: SkeletonLine[],
  eoIndex: number,
  dr: number,
  drAxis: CubeAxis,
  eoAxis: CubeAxis | null,
  triggerSide: SkeletonSide,
  drStart: string,
): SkeletonSwitch[] {
  const switches: SkeletonSwitch[] = []
  const add = (stage: SkeletonSwitch['stage'], skeleton: string, side: SkeletonSide) => {
    const measured = measureDRM(scramble, skeleton, drAxis, eoAxis, side)
    if (measured)
      switches.push({ ...measured, stage, skeleton })
  }
  const next = firstSide(lines[eoIndex + 1])
  if (next !== lastSide(lines[eoIndex]))
    add('eo', skeletonText(lines.slice(0, eoIndex + 1)), next)
  const drLine = lines[dr]
  if (drLine.normal.length && drLine.inverse.length && firstSide(drLine) !== triggerSide)
    add('rzp', drStart, triggerSide)
  else if (eoIndex + 1 < dr && lastSide(lines[dr - 1]) !== triggerSide)
    add('rzp', skeletonText(lines.slice(0, dr)), triggerSide)
  return switches
}

/** Side of the last move written on a line. */
function lastSide(line: SkeletonLine): SkeletonSide {
  if (!line.inverse.length)
    return 'normal'
  if (!line.normal.length)
    return 'inverse'
  return line.moves.trim().endsWith(')') ? 'inverse' : 'normal'
}

/** Move the first `count` moves of the DR step on `side` to the RZP step before it. */
function moveToRzp(steps: SkeletonStep[], side: SkeletonSide, count: number) {
  const index = steps.findIndex(s => s.kind === 'dr')
  if (index < 0)
    return
  const dr = steps[index]
  const moved = dr[side].splice(0, count)
  dr.moves -= count
  let rzp = steps[index - 1]
  if (rzp?.kind !== 'rzp') {
    rzp = { kind: 'rzp', lines: [...dr.lines], normal: [], inverse: [], moves: 0, total: dr.total - dr.moves - count, stage: SkeletonStage.EO, label: '' }
    steps.splice(index, 0, rzp)
  }
  rzp[side].push(...moved)
  rzp.moves += count
  rzp.total += count
}

/**
 * Half turns after the last quarter turn of the line reaching HTR belong to the finish: HTR ends with that quarter
 * turn (the half turns keep the cube in HTR). Splits the line between an HTR step and the finish step after it, and
 * returns the side and number of moves moved to the finish.
 */
function splitHtrTail(steps: SkeletonStep[], lines: SkeletonLine[], index: number): { side: SkeletonSide, count: number } | null {
  const line = lines[index]
  const side = lastSide(line)
  const moves = line[side]
  let lastQuarter = moves.length - 1
  while (lastQuarter >= 0 && !isQuarterTurn(moves[lastQuarter])) lastQuarter--
  const count = moves.length - 1 - lastQuarter
  if (lastQuarter < 0 || !count)
    return null
  const at = steps.findIndex(s => s.lines.includes(index))
  const step = steps[at]
  if (step.kind === 'htr' && step.lines[step.lines.length - 1] === index) {
    let finish = steps[at + 1]
    if (finish?.kind !== 'finish') {
      finish = { kind: 'finish', lines: [], normal: [], inverse: [], moves: 0, total: 0, stage: step.stage, label: '' }
      steps.splice(at + 1, 0, finish)
    }
    finish[side].unshift(...step[side].splice(step[side].length - count))
    finish.lines.unshift(index)
    finish.stage = Math.max(finish.stage, step.stage)
    step.stage = SkeletonStage.HTR
  }
  else if (step.kind === 'finish' && step.lines[0] === index && steps[at - 1]?.kind === 'dr') {
    const htr: SkeletonStep = {
      kind: 'htr',
      lines: [index],
      normal: line.normal.slice(0, side === 'normal' ? -count : undefined),
      inverse: line.inverse.slice(0, side === 'inverse' ? -count : undefined),
      moves: 0,
      total: 0,
      stage: SkeletonStage.HTR,
      label: '',
    }
    step.normal.splice(0, htr.normal.length)
    step.inverse.splice(0, htr.inverse.length)
    steps.splice(at, 0, htr)
  }
  else {
    return null
  }
  for (const s of steps)
    s.moves = s.normal.length + s.inverse.length
  return { side, count }
}

function extractTrigger(line: SkeletonLine, drAxis: CubeAxis): SkeletonTrigger | null {
  const side = lastSide(line)
  const moves = side === 'normal' ? line.normal : line.inverse
  const breaking = moves.flatMap((m, i) => (isQuarterTurn(m) && AXIS_OF_FACE[m[0]] !== drAxis ? [i] : []))
  if (!breaking.length)
    return null
  let start = breaking[0]
  if (moves.length - start > MAX_TRIGGER_LENGTH)
    start = breaking.find(i => moves.length - i <= MAX_TRIGGER_LENGTH) ?? breaking[breaking.length - 1]
  const previous = breaking.filter(i => i < start)
  const rzpEnd = previous.length ? previous[previous.length - 1] + 1 : 0
  const trigger = moves.slice(start)
  return {
    moves: trigger.join(' '),
    key: canonicalTrigger(trigger, drAxis, null),
    side,
    length: trigger.length,
    setup: moves.slice(rzpEnd, start).join(' '),
    rzp: moves.slice(0, rzpEnd).join(' '),
  }
}

export function analyzeSkeleton(scramble: string, comment: string, solution?: string): SkeletonAnalysis | null {
  if (!comment?.trim())
    return null
  const s = parseAlgorithm(normalizeText(scramble))
  if (!s)
    return null
  const solutionMoves = solution ? parseSolution(solution) : null
  const written = replayCandidates(s, comment)
  const blocks = solutionMoves
    ? [...written, ...extensionCandidates(s, comment, solutionMoves, Math.max(0, ...written.map(b => matchScore(b, solutionMoves))))]
    : written
  const repairedBlocks = new Set<SkeletonBlock>()
  const candidates = blocks.map((b) => {
    const fixed = !b.mismatches.length ? null : (solutionMoves && repairBlock(s, b, solutionMoves)) || shiftBoundaries(s, b)
    if (!fixed)
      return b
    fixed.inverted = b.inverted
    fixed.replacements = b.replacements
    repairedBlocks.add(fixed)
    return fixed
  })
  // A replacement breaking the labels (`[...]` meant for later lines) loses to the text as written.
  let main = pickMain(candidates.filter(b => !b.replacements?.length || !b.mismatches.length), solutionMoves)
  // Insertions applied to an earlier step (`@ = U2` extending the DR); a finish leaving pieces stays a skeleton.
  // Without mismatches, only definitions written inside the skeleton, before the lines continuing from them.
  if (main) {
    const labeled = (b: SkeletonBlock) => b.lines.filter(l => l.expected !== null).length
    const written = main
    const defined = replayCandidates(s, comment, true)
      .filter(b => !b.mismatches.length && b.reached >= written.reached && labeled(b) >= labeled(written) && b.lines[0].raw === written.lines[0].raw)
    if (written.mismatches.some(i => i < written.lines.length - 1))
      main = pickMain(defined, solutionMoves) ?? main
    else
      main = pickMain([written, ...defined.filter(b => definedInside(comment, b))], solutionMoves)
  }
  if (main?.replacements?.length && solutionMoves) {
    const inserted = insertedSliceReading(s, scramble, main, blocks, solutionMoves)
    if (inserted) {
      main = inserted.block
      if (inserted.repaired)
        repairedBlocks.add(main)
    }
  }
  const repaired = !!main && repairedBlocks.has(main)
  if (main) {
    main = splitEOBySide(scramble, main) ?? main
    main = trimEOTail(scramble, main) ?? main
  }
  const outcome = outcomeOf(main)
  const lines = main?.lines ?? []
  const hasDR = DR_OUTCOMES.includes(outcome)
  const seo = main ? sliceEO(scramble, main, hasDR ? main.firstAt[SkeletonStage.DR] : undefined) : null
  const kinds = main ? lineKinds(scramble, main, outcome, seo?.index) : []
  const steps = main ? buildSteps(main, kinds) : []
  const seoStep = steps.find(x => x.kind === 'seo')
  if (seo?.detail && seoStep)
    seoStep.detail = seo.detail
  const totalOf = (kind: SkeletonStepKind) => {
    const matching = steps.filter(x => x.kind === kind)
    return matching.length ? matching[matching.length - 1].total : null
  }

  let eoAxis: CubeAxis | null = null
  let drAxis: CubeAxis | null = null
  let trigger: SkeletonTrigger | null = null
  let drSubset: string | null = null
  let drCorners: string | null = null
  let drEdges: number | null = null
  let drQt: number | null = null
  let htrSubset: string | null = null
  let htrGroup: string | null = null
  let drm: SkeletonDRM | null = null
  let triggerDrm: SkeletonDRM | null = null
  let switches: SkeletonSwitch[] = []
  const checkpoints: SkeletonAnalysis['checkpoints'] = {}
  const eoIndex = seo || !main || !credibleEO(main) ? undefined : main.firstAt[SkeletonStage.EO]
  if (main && eoIndex !== undefined)
    checkpoints.eo = skeletonText(lines.slice(0, eoIndex + 1))
  if (main && hasDR) {
    const dr = main.firstAt[SkeletonStage.DR]!
    const drLine = lines[dr]
    ;({ eoAxis, drAxis } = stepAxes(eoIndex !== undefined ? lines[eoIndex] : { ...drLine, eo: [] }, drLine))
    checkpoints.rzp = skeletonText(lines.slice(0, dr))
    checkpoints.dr = skeletonText(lines.slice(0, dr + 1))
    if (outcome !== 'dr-merged' && !seo)
      trigger = extractTrigger(drLine, drAxis)
    const side = trigger?.side ?? lastSide(drLine)
    const before = lines.slice(0, dr)
    const split = trigger?.rzp ? trigger.rzp.split(' ') : []
    // State after the DR line's moves on the other side, then the split-off RZP on the trigger side.
    const otherDone = (extra: string[]) => joinSkeleton(
      [...before.flatMap(l => l.normal), ...(side === 'normal' ? extra : drLine.normal)],
      [...before.flatMap(l => l.inverse), ...(side === 'inverse' ? extra : drLine.inverse)],
    )
    checkpoints.drStart = otherDone(split)
    if (!seo) {
      triggerDrm = measureDRM(scramble, checkpoints.drStart, drAxis, eoAxis, side)
      drm = eoIndex !== undefined && eoIndex < dr
        ? measureDRM(scramble, checkpoints.eo!, drAxis, eoAxis, firstSide(lines[eoIndex + 1]))
        : triggerDrm
    }
    if (eoIndex !== undefined && eoIndex < dr && outcome !== 'dr-merged')
      switches = nissSwitches(scramble, lines, eoIndex, dr, drAxis, eoAxis, side, otherDone([]))
    if (split.length)
      moveToRzp(steps, side, split.length)
    const cube = skeletonCube(scramble, checkpoints.dr)
    if (cube) {
      const d = describeDRCube(cube)
      drCorners = drCornerSubset(d)
      if (drCorners && !d.htr) {
        drEdges = d.edges
        drQt = d.qt
        drSubset = `${drCorners} ${d.edges}e`
        const merged = htrSubsetOf(drCorners, d.edges)
        htrSubset = merged?.def.name ?? null
        htrGroup = merged?.def.group ?? null
      }
    }
    const reached = main.firstAt[SkeletonStage.HTR]
    // A line going from DR to solved is HTR and the finish together.
    const htr = outcome === 'dr-merged' ? undefined : htrLineOf(main, dr) ?? (reached !== undefined && reached > dr ? reached : undefined)
    if (htr !== undefined && lines[htr].stage >= SkeletonStage.HTR) {
      const tail = splitHtrTail(steps, lines, htr)
      const normal = lines.slice(0, htr + 1).flatMap(l => l.normal)
      const inverse = lines.slice(0, htr + 1).flatMap(l => l.inverse)
      if (tail)
        (tail.side === 'normal' ? normal : inverse).splice(-tail.count)
      if (tail || htrLineOf(main, dr) !== undefined)
        checkpoints.htr = joinSkeleton(normal, inverse)
    }
  }
  else if (main && eoIndex !== undefined) {
    eoAxis = lines[eoIndex].eo[0] ?? null
  }
  const finishStep = steps.filter(x => x.kind === 'finish').pop()
  if (finishStep && finishStep.stage !== SkeletonStage.SOLVED) {
    const last = finishStep.lines[finishStep.lines.length - 1]
    finishStep.detail = leftPieces(scramble, skeletonText(lines.slice(0, last + 1))) ?? undefined
  }
  // The line reaching HTR or DR may leave the slices itself, without a finish step.
  const lastStep = steps[steps.length - 1]
  const inserts = solutionMoves && hasDR ? insertsOf(scramble, lines, solutionMoves, drAxis) : null
  if (inserts)
    lastStep.inserts = inserts
  applyCancellation(steps, linearSkeleton(scramble, lines).moves)

  return {
    outcome,
    inverted: main?.inverted ?? false,
    repaired,
    mismatches: main ? main.mismatches.map(i => lines[i].raw) : [],
    matchScore: main && solutionMoves ? matchScore(main, solutionMoves) : 0,
    solutionLength: solutionMoves?.length ?? 0,
    blockCount: groupLines(normalizeText(comment)).length,
    niss: lines.some(l => l.inverse.length > 0),
    eoAxis,
    drAxis,
    lines,
    steps,
    eoMoves: totalOf('eo'),
    drMoves: hasDR ? totalOf('dr') : null,
    htrMoves: checkpoints.htr ? totalOf('htr') : null,
    totalMoves: steps.length ? steps[steps.length - 1].total : 0,
    drSubset,
    drCorners,
    drEdges,
    drQt,
    htrSubset,
    htrGroup,
    trigger,
    drm,
    triggerDrm,
    switches,
    replacements: main?.replacements ?? [],
    checkpoints,
  }
}

// ---------------------------------------------------------------- DR case coordinate

function binomial(n: number, k: number): number {
  if (k < 0 || k > n)
    return 0
  let r = 1
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1)
  return r
}

/** Number of DR coordinates: corner orientation (3^7) × E-slice edge positions (C(12, 4)). */
export const DR_COORDINATE_SIZE = 2187 * 495

/**
 * Coordinate of the DR case of a cube in the UD-DR frame: corner orientation and the positions of the
 * E-slice edges. States with the same coordinate need the same DR moves.
 */
export function drCoordinate(cube: Cube): number {
  // Raw cubie arrays are indexed by piece; the inverse lists what sits at each position.
  const inverse = cube.clone()
  inverse.inverse()
  const corners = inverse.getRawCorners()
  let co = 0
  for (let i = 0; i < 7; i++) co = co * 3 + (corners[i] % 3)
  const edges = inverse.getRawEdges()
  let slice = 0
  let k = 0
  for (let pos = 0; pos < 12; pos++) {
    if (edges[pos] >> 1 >= 8)
      slice += binomial(pos, ++k)
  }
  return slice * 2187 + co
}

// ---------------------------------------------------------------- DRM / ARM

export interface DRMInfo {
  /** Misoriented corners and edges relative to the DR axis, e.g. `4c4e`. */
  drm: string
  /** Corners and edges of the DRM relative to the remaining axis, e.g. `21` (ARM-2c1e). */
  arm: string
}

/**
 * DRM and ARM of a cube in the frame of `skeletonCube` (DR axis UD, EO axis FB). ARM counts the bad
 * corners whose U/D sticker faces R/L and the E-slice edges on the UF/UB/DF/DB positions.
 */
export function drmOf(cube: Cube): DRMInfo {
  const f = cube.toFaceletString()
  const isUD = (c: string) => c === 'U' || c === 'D'
  let corners = 0
  let armCorners = 0
  let edges = 0
  let armEdges = 0
  for (let face = 0; face < 6; face++) {
    const at = (i: number) => f[face * 9 + i]
    if (face < 2) {
      for (const i of [1, 3, 5, 7]) {
        if (!isUD(at(i))) {
          edges += 2
          if (i === 1 || i === 7)
            armEdges++
        }
      }
    }
    else {
      for (const i of [0, 2, 6, 8]) {
        if (isUD(at(i))) {
          corners++
          if (face < 4)
            armCorners++
        }
      }
    }
  }
  return { drm: `${corners}c${edges}e`, arm: `${armCorners}${armEdges}` }
}

// ---------------------------------------------------------------- DR pairs

export interface DRPairs {
  /** Pair corners beside bad edges: a long pair counts as two short pairs. */
  short: number
  /** Bad edge with pair corners on both sides. */
  long: number
  /** Good edge with pair corners on both sides. */
  hollow: number
}

/**
 * U/D-layer edges in the `drmOf` frame: the edge's U/D facelet, then the U/D-layer facelet and the facelet on
 * the edge's side face of each corner beside it.
 */
const PAIR_EDGES = [
  [1, 0, 47, 2, 45],
  [5, 2, 20, 8, 18],
  [7, 8, 38, 6, 36],
  [3, 6, 29, 0, 27],
  [10, 9, 42, 11, 44],
  [14, 11, 24, 17, 26],
  [16, 17, 51, 15, 53],
  [12, 15, 33, 9, 35],
]

/**
 * Pairs of a cube in the frame of `skeletonCube` (DR axis UD, EO axis FB). A pair corner sits beside a U/D-layer
 * edge with its U/D sticker on neither the U/D face nor the edge's side face, e.g. URF and UR after `R B2`.
 */
export function drPairsOf(cube: Cube): DRPairs {
  const f = cube.toFaceletString()
  const isUD = (i: number) => f[i] === 'U' || f[i] === 'D'
  const pairs: DRPairs = { short: 0, long: 0, hollow: 0 }
  for (const [edge, ud1, side1, ud2, side2] of PAIR_EDGES) {
    const corners = Number(!isUD(ud1) && !isUD(side1)) + Number(!isUD(ud2) && !isUD(side2))
    if (!isUD(edge)) {
      pairs.short += corners
      if (corners === 2)
        pairs.long++
    }
    else if (corners === 2) {
      pairs.hollow++
    }
  }
  return pairs
}

/** Both bad E-slice edges on an F/B face, both on an R/L face, or diagonal. */
export type ESliceLayout = 'fb' | 'rl' | 'x'

/** Facelets of the E-slice positions FR, FL, BR, BL in the `drmOf` frame. */
const E_SLICE_FACELETS = [[41, 21], [39, 32], [48, 23], [50, 30]]

/** Layout of the bad edges in the E slice of a cube in the `drmOf` frame, when exactly two are bad. */
export function eSliceLayoutOf(cube: Cube): ESliceLayout | null {
  const f = cube.toFaceletString()
  const bad = E_SLICE_FACELETS
    .map(([a, b], pos) => (/[UD]/.test(f[a] + f[b]) ? pos : -1))
    .filter(pos => pos >= 0)
  if (bad.length !== 2)
    return null
  const [a, b] = bad
  if ((a >> 1) === (b >> 1))
    return 'fb'
  return (a & 1) === (b & 1) ? 'rl' : 'x'
}
