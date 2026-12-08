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

/** Trailing same-axis moves of `moves`, as per-face powers. */
function tailBlock(moves: string[]): { axis: number; powers: number[]; size: number } | null {
  const last = moves.length ? parseMove(moves[moves.length - 1]) : null
  if (!last) return null
  const powers = [0, 0]
  let size = 0
  for (let i = moves.length - 1; i >= 0; i--) {
    const m = parseMove(moves[i])
    if (!m || m.axis !== last.axis) break
    powers[m.face] = (powers[m.face] + m.power) % 4
    size++
  }
  return { axis: last.axis, powers, size }
}

/** Merges consecutive moves on the same axis. */
function simplify(moves: string[]): string[] {
  const result: string[] = []
  for (let i = 0; i < moves.length; ) {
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

interface Candidate {
  skeleton: string
  offset: number
  axis: number
  merge: number[]
  finish: (f: string[]) => string[]
}

/**
 * The skeleton itself plus every variant whose trailing same-axis block of N or P is replaced by another
 * element of that axis group. `offset` is the move count change of the block, `merge` the per-face powers
 * the finish has to absorb, and `finish` maps a solution of the variant back onto the written skeleton.
 */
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

function candidates(skeleton: string): Candidate[] | null {
  const parsed = parseSkeleton(skeleton)
  if (!parsed) return null
  const { normal, inverse } = parsed

  const result: Candidate[] = [
    { skeleton: joinSkeleton(normal, inverse), offset: 0, axis: 0, merge: [0, 0], finish: f => f },
  ]
  for (const side of ['normal', 'inverse'] as const) {
    const moves = side === 'normal' ? normal : inverse
    const block = tailBlock(moves)
    if (!block) continue
    const kept = moves.slice(0, moves.length - block.size)
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) {
        if (a === block.powers[0] && b === block.powers[1]) continue
        const replaced = [...kept, ...blockMoves(block.axis, [a, b])]
        const offset = blockMoves(block.axis, [a, b]).length - block.size
        if (side === 'normal') {
          const merge = [a - block.powers[0], b - block.powers[1]]
          const moves = blockMoves(block.axis, merge)
          result.push({
            skeleton: joinSkeleton(replaced, inverse),
            offset,
            axis: block.axis,
            merge,
            finish: f => [...moves, ...f],
          })
        } else {
          const merge = [block.powers[0] - a, block.powers[1] - b]
          const moves = blockMoves(block.axis, merge)
          result.push({
            skeleton: joinSkeleton(normal, replaced),
            offset,
            axis: block.axis,
            merge,
            finish: f => [...f, ...moves],
          })
        }
      }
    }
  }
  return result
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
): FinishSolution | null {
  const parsed = parseSkeleton(skeleton)
  let best: FinishSolution | null = null
  let limit = below
  for (const c of candidates(skeleton) ?? []) {
    const merge = c.merge.map(p => ((p % 4) + 4) % 4)
    if (merge.some(Boolean) && !accept(AXIS_FACES[c.axis], merge)) continue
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
  for (const c of candidates(skeleton) ?? []) {
    const merge = c.merge.map(p => ((p % 4) + 4) % 4)
    if (merge.some(Boolean) && !accept(AXIS_FACES[c.axis], merge)) continue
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

/** Like `solveCancellingFinish`, without restricting the finish to any group (min2phase, an upper bound). */
export function solveFreeFinish(
  scramble: string,
  skeleton: string,
  below: number,
  probeMax = 3000,
): FinishSolution | null {
  return solveCancellingFinish(skeleton, below, (variant, maxDepth) => {
    const cube = skeletonCube(scramble, variant)
    return cube && solve(cube, maxDepth, probeMax)
  })
}
