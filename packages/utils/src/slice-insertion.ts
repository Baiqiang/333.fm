/**
 * How a solution solves the slices its skeleton leaves (`LS` / `DS`): by slice moves inserted along the skeleton, or
 * by a blockyfish, the 8-move edge 3-cycle `U2 R2 U2 F2 U2 R2 U2 F2` cancelling into it.
 *
 * Words are lists of blocks, one per run of parallel moves: `axis * 16 + first * 4 + second`, with the quarter turns
 * of the two faces of the axis. A slice move is a block turning both faces and a rotation of the moves after it.
 */

import type { CubeAxis } from './dr'
import type { Slice } from './leave-slice'

export interface SliceInsert {
  /** One slice, or both of a double slice when their moves can't be told apart. */
  slices: Slice[]
  /** Moves added to the solution, negative when more moves cancel than are inserted. */
  moves: number
  method: 'slice' | 'blockyfish'
}

type Word = number[]
type Rotation = readonly number[]

const FACES = 'UDRLFB'
const SUFFIXES = ['', '', '2', '\'']
const SLICE_AXIS: Record<Slice, number> = { E: 0, M: 1, S: 2 }
const DR_SLICE: Record<CubeAxis, Slice> = { UD: 'E', RL: 'M', FB: 'S' }

const IDENTITY: Rotation = [0, 1, 2, 3, 4, 5]
/** y, x and z: the face moved by each move written after the rotation. */
const AXIS_ROTATIONS: Rotation[] = [[0, 1, 5, 4, 2, 3], [4, 5, 2, 3, 1, 0], [3, 2, 0, 1, 4, 5]]
const QUARTERS = [1, 2, 3]

/** `a` applied to the moves first, then `b`. */
const compose = (a: Rotation, b: Rotation): Rotation => a.map(f => b[f])
const ROTATIONS: Rotation[][] = AXIS_ROTATIONS.map((r) => {
  const half = compose(r, r)
  return [IDENTITY, r, half, compose(half, r)]
})

const firstPower = (b: number) => (b >> 2) & 3
const secondPower = (b: number) => b & 3
const blockOf = (axis: number, first: number, second: number) => axis * 16 + (first & 3) * 4 + (second & 3)

function push(word: Word, block: number) {
  if (!(block & 15))
    return
  const last = word[word.length - 1]
  if (last === undefined || last >> 4 !== block >> 4) {
    word.push(block)
    return
  }
  word.pop()
  const merged = blockOf(block >> 4, firstPower(last) + firstPower(block), secondPower(last) + secondPower(block))
  if (merged & 15)
    word.push(merged)
}

function multiply(...words: Word[]): Word {
  const out: Word = []
  for (const w of words) {
    for (const b of w) push(out, b)
  }
  return out
}

const invertBlock = (b: number) => blockOf(b >> 4, 4 - firstPower(b), 4 - secondPower(b))
const invert = (w: Word): Word => w.map(invertBlock).reverse()
const lengthOf = (w: Word) => w.reduce((n, b) => n + Number(firstPower(b) > 0) + Number(secondPower(b) > 0), 0)

function rotateBlock(block: number, rotation: Rotation): number {
  const face = rotation[(block >> 4) * 2]
  return face & 1
    ? blockOf(face >> 1, secondPower(block), firstPower(block))
    : blockOf(face >> 1, firstPower(block), secondPower(block))
}

function parse(moves: readonly string[]): Word {
  const out: Word = []
  for (const m of moves) {
    const face = FACES.indexOf(m[0])
    const power = SUFFIXES.indexOf(m.slice(1), 1)
    push(out, face & 1 ? blockOf(face >> 1, 0, power) : blockOf(face >> 1, power, 0))
  }
  return out
}

function render(word: Word): string[] {
  return word.flatMap(b => [firstPower(b), secondPower(b)].flatMap((p, i) => (p ? [FACES[(b >> 4) * 2 + i] + SUFFIXES[p]] : [])))
}

/** Word with the slice moves of `axes` ignored: equal for two words exactly when they differ by such moves. */
function withoutSlices(word: Word, axes: readonly number[]): Word {
  const out: Word = []
  let rotation = IDENTITY
  for (const b of word) {
    const block = rotateBlock(b, rotation)
    const axis = block >> 4
    const second = secondPower(block)
    if (!axes.includes(axis) || !second) {
      push(out, block)
      continue
    }
    push(out, blockOf(axis, firstPower(block) + second, 0))
    rotation = compose(rotation, ROTATIONS[axis][4 - second])
  }
  return out
}

/** What is left of a conjugate `g w g⁻¹` without its setup moves. */
function cyclicallyReduced(word: Word): Word {
  const out = [...word]
  while (out.length > 1 && out[0] >> 4 === out[out.length - 1] >> 4) {
    const last = out.pop()!
    out.splice(0, 1, ...multiply([last], [out[0]]))
    if (out.length && out[0] >> 4 === last >> 4)
      break
  }
  return out
}

/** `U2 R2 U2 F2 U2 R2 U2 F2` up to where it starts, its direction and the orientation. */
function isBlockyfish(word: Word): boolean {
  if (word.length !== 8 || word.some(b => (b & 15) !== 8 && (b & 15) !== 2))
    return false
  return [0, 1].some((start) => {
    const at = (i: number) => word[(start + i) % 8]
    return at(0) === at(2) && at(0) === at(4) && at(0) === at(6) && at(1) === at(5) && at(3) === at(7)
      && at(1) >> 4 !== at(3) >> 4
  })
}

const ALL_AXES = [0, 1, 2]
const HALF_TURNS = [8, 2]
const MAX_EXPANDED = 2000

/** The word cut in two at every place, also between parallel moves and halfway through a half turn. */
function cuts(word: Word): [Word, Word][] {
  const out: [Word, Word][] = [[[], word]]
  word.forEach((block, i) => {
    const before = word.slice(0, i)
    const after = word.slice(i + 1)
    const [first, second] = [firstPower(block), secondPower(block)]
    const heads = [[first, second]]
    if (first && second)
      heads.push([first, 0], [0, second])
    if (first === 2)
      heads.push([1, second], [1, 0])
    if (second === 2)
      heads.push([first, 1], [0, 1])
    const seen = new Set<number>()
    for (const [a, b] of heads) {
      const head = blockOf(block >> 4, a, b)
      const tail = blockOf(block >> 4, first - a + 4, second - b + 4)
      if (seen.has(head))
        continue
      seen.add(head)
      out.push([[...before, head], tail & 15 ? [tail, ...after] : after])
    }
  })
  return out
}

/** The word with a blockyfish solving edges of the slice of `axis` inserted, in every way. */
function withBlockyfish(word: Word, axis: number): Word[] {
  const [b, c] = ALL_AXES.filter(x => x !== axis)
  const inserted: Word[] = []
  for (const p of HALF_TURNS) {
    for (const q of HALF_TURNS) {
      const half = [axis * 16 + 8, b * 16 + p, axis * 16 + 8, c * 16 + q]
      const whole = [...half, ...half]
      for (let start = 0; start < 4; start++)
        inserted.push([...whole.slice(start), ...whole.slice(0, start)])
    }
  }
  return cuts(word).flatMap(([head, tail]) => inserted.map(x => multiply(head, x, tail)))
}

/** What is left of a word to be written, slice moves of `axes` ignored, and the rotation they caused so far. */
interface Remainder {
  axes: readonly number[]
  word: Word
  length: number
  rotation: Rotation
}

const remainder = (word: Word, axes: readonly number[]): Remainder => {
  const rest = withoutSlices(word, axes)
  return { axes, word: rest, length: lengthOf(rest), rotation: IDENTITY }
}

function advance(r: Remainder, move: number): Remainder {
  let block = rotateBlock(move, r.rotation)
  let { rotation } = r
  const axis = block >> 4
  const second = secondPower(block)
  if (second && r.axes.includes(axis)) {
    block = blockOf(axis, second, 0)
    rotation = compose(rotation, ROTATIONS[axis][4 - second])
  }
  const word = multiply([invertBlock(block)], r.word)
  return { axes: r.axes, word, length: lengthOf(word), rotation }
}

const SINGLE_MOVES = ALL_AXES.flatMap(axis => QUARTERS.flatMap(power => [blockOf(axis, power, 0), blockOf(axis, 0, power)]))

interface SearchState {
  from: Remainder
  to: Remainder
  depth: number
  move: number
  previous: SearchState | null
}

/**
 * Length of the shortest word passing `accept` that equals `from` up to slice moves of `fromAxes` and `to` up to
 * those of `toAxes`: the solution once the first slice is inserted. Null when none is found (A* search on the moves
 * left on either side).
 */
function shortestBetween(
  from: Word,
  fromAxes: readonly number[],
  to: Word,
  toAxes: readonly number[],
  maxLength: number,
  accept: (word: Word) => boolean,
): number | null {
  const bound = (s: SearchState) => s.depth + Math.max(s.from.length, s.to.length)
  const queue: SearchState[][] = []
  const add = (s: SearchState) => (queue[bound(s)] ??= []).push(s)
  const start: SearchState = { from: remainder(from, fromAxes), to: remainder(to, toAxes), depth: 0, move: 0, previous: null }
  add(start)
  const seen = new Map<string, number>()
  let expanded = 0
  for (let f = bound(start); f <= maxLength; f++) {
    while (queue[f]?.length) {
      // The last one added is the deepest of its bound.
      const s = queue[f].pop()!
      if (!s.from.length && !s.to.length) {
        const moves: Word = []
        for (let x = s; x.previous; x = x.previous) moves.push(x.move)
        if (accept(multiply(moves.reverse())))
          return s.depth
        continue
      }
      const key = `${s.from.word.join()}|${s.to.word.join()}|${s.from.rotation.join('')}${s.to.rotation.join('')}`
      if ((seen.get(key) ?? Infinity) <= s.depth)
        continue
      seen.set(key, s.depth)
      if (expanded++ > MAX_EXPANDED)
        return null
      for (const move of SINGLE_MOVES) {
        const next = { from: advance(s.from, move), to: advance(s.to, move), depth: s.depth + 1, move, previous: s }
        if (bound(next) <= maxLength)
          add(next)
      }
    }
  }
  return null
}

const MAX_FIRST_INSERT = 8

const withoutAnySlice = (w: Word) => withoutSlices(w, ALL_AXES)

/** Whether slice moves inserted into one sequence of moves can give the other. */
export function differsBySlices(a: readonly string[], b: readonly string[]): boolean {
  return withoutAnySlice(parse(a)).join() === withoutAnySlice(parse(b)).join()
}

/** Slices left by a sequence of moves on the scramble, null when other pieces are unsolved. */
export type SlicesLeft = (moves: string[]) => readonly Slice[] | null

/** Inserts of a double slice, `first` counted before `second` is inserted. */
function doubleInserts(skeleton: Word, solution: Word, first: Slice, second: Slice, slicesLeft: SlicesLeft): SliceInsert[] | null {
  const [axisA, axisB] = [SLICE_AXIS[first], SLICE_AXIS[second]]
  const key = (w: Word) => withoutAnySlice(w).join()
  const skeletonLength = lengthOf(skeleton)
  const limit = skeletonLength + MAX_FIRST_INSERT
  const accept = (w: Word) => {
    const left = slicesLeft(render(w))
    return left?.length === 1 && left[0] === second
  }
  let best: number | null = null
  const inserts = (methodA: SliceInsert['method'], methodB: SliceInsert['method']): SliceInsert[] => [
    { slices: [first], moves: best! - skeletonLength, method: methodA },
    { slices: [second], moves: lengthOf(solution) - best!, method: methodB },
  ]
  const compare = (from: Word, to: Word, fromAxis = axisA, toAxis = axisB) => {
    const length = shortestBetween(from, [fromAxis], to, [toAxis], best === null ? limit : best - 1, accept)
    if (length !== null)
      best = length
  }
  const [from, to] = [key(skeleton), key(solution)]
  if (from === to) {
    compare(skeleton, solution)
    // The edges of a slice can also be solved with moves of another slice, e.g. `S2 U S2`.
    for (const [a, b] of best === null ? ALL_AXES.flatMap(x => ALL_AXES.map(y => [x, y])) : []) {
      if (a !== b && (a !== axisA || b !== axisB))
        compare(skeleton, solution, a, b)
    }
    return best === null ? null : inserts('slice', 'slice')
  }
  const distinct = (words: Word[], axis: number) =>
    [...new Map(words.map(w => [withoutSlices(w, [axis]).join(), w])).values()]
  const fromFish = distinct(withBlockyfish(skeleton, axisA), axisA)
  const toFish = distinct(withBlockyfish(solution, axisB), axisB)
  fromFish.filter(w => key(w) === to).forEach(w => compare(w, solution))
  if (best !== null)
    return inserts('blockyfish', 'slice')
  toFish.filter(w => key(w) === from).forEach(w => compare(skeleton, w))
  if (best !== null)
    return inserts('slice', 'blockyfish')
  const byKey = new Map<string, Word[]>()
  for (const w of fromFish) {
    const k = key(w)
    byKey.set(k, [...byKey.get(k) ?? [], w])
  }
  toFish.forEach(w => byKey.get(key(w))?.forEach(v => compare(v, w)))
  return best === null ? null : inserts('blockyfish', 'blockyfish')
}

/**
 * Moves each slice left by the skeleton costs in the solution, both written as one sequence of moves; the DR slice
 * comes first and is counted before the other one is inserted. Two slices that can't be told apart are one insert.
 * Null when the solution isn't the skeleton with slice moves or blockyfish inserted.
 */
export function sliceInserts(
  skeletonMoves: readonly string[],
  solutionMoves: readonly string[],
  slices: readonly Slice[],
  drAxis: CubeAxis | null,
  slicesLeft: SlicesLeft,
): SliceInsert[] | null {
  const skeleton = parse(skeletonMoves)
  const solution = parse(solutionMoves)
  if (slices.length === 2) {
    const drSlice = drAxis && DR_SLICE[drAxis]
    const orders = [[slices[0], slices[1]], [slices[1], slices[0]]].filter(([first]) => !slices.includes(drSlice as Slice) || first === drSlice)
    const found = orders
      .map(([first, second]) => doubleInserts(skeleton, solution, first, second, slicesLeft))
      .filter((x): x is SliceInsert[] => !!x)
      .sort((a, b) => a[0].moves - b[0].moves)
    if (found.length)
      return found[0]
  }
  const difference = cyclicallyReduced(multiply(invert(withoutAnySlice(skeleton)), withoutAnySlice(solution)))
  if (difference.length && !isBlockyfish(difference))
    return null
  return [{ slices: [...slices], moves: lengthOf(solution) - lengthOf(skeleton), method: difference.length ? 'blockyfish' : 'slice' }]
}
