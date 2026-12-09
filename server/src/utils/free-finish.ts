/**
 * Finish after DR without staying in the DR group, counting cancellations with the skeleton's last moves.
 *
 * A finish F after the skeleton N (P) yields the solution N F P⁻¹. Besides solving the DR state itself, F may
 * cancel into the trailing same-axis block of N, or into the leading block of P⁻¹ (the trailing block of P).
 * Each case replaces that block with another element of its axis group and solves the new state with
 * min2phase, which is near-optimal: the result is an upper bound, not a proven optimum.
 */

import { cancelledLength, reverseTwists, skeletonCube } from '@333fm/utils'
import { Cube } from 'insertionfinder'
import min2phase from 'min2phase.js'

import type { FinishSolution } from '@/utils/dr-finish'

const AXIS_FACES = ['UD', 'RL', 'FB']
const POWERS: Record<string, number> = { '': 1, '2': 2, "'": 3 }
const SUFFIXES = ['', '', '2', "'"]
const FACELET_ORDER = [0, 2, 4, 1, 3, 5]

let initialized = false

function solve(cube: Cube, maxDepth: number, probeMax: number): string[] | null {
  if (cube.isSolved()) return []
  if (maxDepth < 1) return null
  if (!initialized) {
    min2phase.initFull()
    initialized = true
  }
  const f = cube.toFaceletString()
  const facelets = FACELET_ORDER.map(i => f.slice(i * 9, i * 9 + 9)).join('')
  const search = new min2phase.Search()
  let best: string | null = null
  for (
    let r: string = search.solution(facelets, maxDepth, probeMax, 0, 0);
    !r.startsWith('Error');
    r = search.next(probeMax, 0, 0)
  )
    best = r
  return best === null ? null : best.split(/\s+/).filter(Boolean)
}

interface Move {
  axis: number
  face: number
  power: number
}

function parseMove(text: string): Move | null {
  const m = /^([UDRLFB])(2|'|)$/.exec(text)
  if (!m) return null
  const axis = AXIS_FACES.findIndex(a => a.includes(m[1]))
  return { axis, face: AXIS_FACES[axis].indexOf(m[1]), power: POWERS[m[2]] }
}

function blockMoves(axis: number, powers: number[]): string[] {
  return powers.flatMap((p, face) => {
    const power = ((p % 4) + 4) % 4
    return power ? [AXIS_FACES[axis][face] + SUFFIXES[power]] : []
  })
}

interface Block {
  axis: number
  powers: number[]
  size: number
}

/** Up to `count` trailing same-axis blocks of `moves`, last first, as per-face powers. */
function tailBlocks(moves: string[], count: number): Block[] {
  const blocks: Block[] = []
  let i = moves.length - 1
  while (blocks.length < count && i >= 0) {
    const axis = parseMove(moves[i])!.axis
    const block: Block = { axis, powers: [0, 0], size: 0 }
    for (; i >= 0 && parseMove(moves[i])!.axis === axis; i--) {
      const m = parseMove(moves[i])!
      block.powers[m.face] = (block.powers[m.face] + m.power) % 4
      block.size++
    }
    blocks.push(block)
  }
  return blocks
}

/** Merges consecutive moves on the same axis. */
function simplify(moves: string[]): string[] {
  const result: string[] = []
  for (let i = 0; i < moves.length;) {
    const axis = parseMove(moves[i])!.axis
    const powers = [0, 0]
    for (; i < moves.length && parseMove(moves[i])!.axis === axis; i++) {
      const m = parseMove(moves[i])!
      powers[m.face] += m.power
    }
    result.push(...blockMoves(axis, powers))
  }
  return result
}

function joinSkeleton(normal: string[], inverse: string[]): string {
  return [...normal, ...(inverse.length ? ['(', ...inverse, ')'] : [])].join(' ')
}

interface Merge {
  axis: number
  powers: number[]
}

interface Candidate {
  skeleton: string
  offset: number
  merges: Merge[]
  finish: (f: string[]) => string[]
}

function parseSkeleton(skeleton: string): { normal: string[]; inverse: string[] } | null {
  const normal: string[] = []
  const inverse: string[] = []
  let inInverse = false
  for (const token of skeleton.replace(/[()]/g, ' $& ').split(/\s+/).filter(Boolean)) {
    if (token === '(' || token === ')') inInverse = token === '('
    else if (parseMove(token)) (inInverse ? inverse : normal).push(token)
    else return null
  }
  return { normal, inverse }
}

/** Moves `finish` adds to the skeleton, cancelling with both its normal and (inverted) inverse moves. */
function finishLength(skeleton: { normal: string[]; inverse: string[] }, finish: string[]): number {
  const { normal, inverse } = skeleton
  const solution = [...normal, ...finish, ...reverseTwists(inverse.join(' ')).split(' ').filter(Boolean)]
  return cancelledLength(solution) - cancelledLength(normal) - cancelledLength(inverse)
}

/**
 * The skeleton itself plus every variant where, on N or P, the last `depth` same-axis blocks are cut: the
 * deepest one is replaced by another element of its axis group and the later ones are dropped. `offset` is
 * the move count change, `merges` the per-axis powers the finish has to absorb (in finish order), and
 * `finish` maps a solution of the variant back onto the written skeleton.
 */
function candidates(skeleton: string, depth: number, dropOnly = false): Candidate[] | null {
  const parsed = parseSkeleton(skeleton)
  if (!parsed) return null
  const { normal, inverse } = parsed

  const result: Candidate[] = [{ skeleton: joinSkeleton(normal, inverse), offset: 0, merges: [], finish: f => f }]
  for (const side of ['normal', 'inverse'] as const) {
    const moves = side === 'normal' ? normal : inverse
    const blocks = tailBlocks(moves, depth)
    let size = 0
    blocks.forEach((block, level) => {
      size += block.size
      const kept = moves.slice(0, moves.length - size)
      const dropped = blocks.slice(0, level)
      for (let a = 0; a < 4; a++) {
        for (let b = 0; b < 4; b++) {
          if ((a === block.powers[0] && b === block.powers[1]) || (dropOnly && (a || b))) continue
          const replaced = [...kept, ...blockMoves(block.axis, [a, b])]
          const offset = blockMoves(block.axis, [a, b]).length - size
          // Normal: F = (dropped blocks)⁻¹ · original⁻¹ · new · G; inverse: F = G · new⁻¹ · original · dropped blocks.
          const merges: Merge[] =
            side === 'normal'
              ? [
                  ...dropped.map(d => ({ axis: d.axis, powers: d.powers.map(p => -p) })),
                  { axis: block.axis, powers: [a - block.powers[0], b - block.powers[1]] },
                ]
              : [{ axis: block.axis, powers: [block.powers[0] - a, block.powers[1] - b] }, ...[...dropped].reverse()]
          const extra = merges.flatMap(m => blockMoves(m.axis, m.powers))
          result.push({
            skeleton: side === 'normal' ? joinSkeleton(replaced, inverse) : joinSkeleton(normal, replaced),
            offset,
            merges,
            finish: side === 'normal' ? f => [...extra, ...f] : f => [...f, ...extra],
          })
        }
      }
    })
  }
  return result
}

function accepted(c: Candidate, accept: (axis: string, merge: number[]) => boolean): boolean {
  return c.merges.every(m => {
    const merge = m.powers.map(p => ((p % 4) + 4) % 4)
    return !merge.some(Boolean) || accept(AXIS_FACES[m.axis], merge)
  })
}

/**
 * Shortest finish of `skeleton` shorter than `below` moves, counted against the written skeleton (moves
 * cancelling with its last moves are subtracted). `solveSkeleton` solves a skeleton variant within `maxDepth`
 * moves; `accept` restricts which block replacements are allowed, e.g. to stay within the DR group.
 */
export function solveCancellingFinish(
  skeleton: string,
  below: number,
  solveSkeleton: (skeleton: string, maxDepth: number) => string[] | null,
  accept: (axis: string, merge: number[]) => boolean = () => true,
  depth = 1,
  dropOnly = false,
): FinishSolution | null {
  const parsed = parseSkeleton(skeleton)
  let best: FinishSolution | null = null
  let limit = below
  for (const c of candidates(skeleton, depth, dropOnly) ?? []) {
    if (!accepted(c, accept)) continue
    const solution = solveSkeleton(c.skeleton, limit - c.offset - 1)
    if (!solution) continue
    const moves = simplify(c.finish(solution))
    // The finish may cancel deeper than the replaced block, e.g. `R2 U D'` into `D U' R'`.
    limit = Math.min(solution.length + c.offset, finishLength(parsed!, moves))
    best = { length: limit, moves }
  }
  return best
}

/**
 * Every finish of `skeleton` counting `length` moves against the written skeleton, the optimum found by
 * `solveCancellingFinish`. `solveAll` lists the finishes of a skeleton variant with exactly `depth` moves, or
 * null when it gives up; the result is null if any variant gave up.
 */
export function allCancellingFinishes(
  skeleton: string,
  length: number,
  solveAll: (skeleton: string, depth: number) => string[][] | null,
  accept: (axis: string, merge: number[]) => boolean = () => true,
): string[][] | null {
  const seen = new Map<string, string[]>()
  for (const c of candidates(skeleton, 1) ?? []) {
    if (!accepted(c, accept)) continue
    if (length - c.offset < 0) continue
    const solutions = solveAll(c.skeleton, length - c.offset)
    if (!solutions) return null
    for (const s of solutions) {
      const moves = simplify(c.finish(s))
      seen.set(moves.join(' '), moves)
    }
  }
  return [...seen.values()]
}

/**
 * Like `solveCancellingFinish`, without restricting the finish to any group (min2phase, an upper bound).
 * Also cuts two blocks deep, e.g. undoing `D2 L` of N with a finish starting `L' D2`.
 */
export function solveFreeFinish(
  scramble: string,
  skeleton: string,
  below: number,
  probeMax = 3000,
  dropOnly = false,
): FinishSolution | null {
  return solveCancellingFinish(
    skeleton,
    below,
    (variant, maxDepth) => {
      const cube = skeletonCube(scramble, variant)
      return cube && solve(cube, maxDepth, probeMax)
    },
    () => true,
    2,
    dropOnly,
  )
}
