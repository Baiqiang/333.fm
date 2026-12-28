/**
 * Shorter solutions reached by inserting slice moves or by swapping a part for an equal sequence that cancels.
 *
 * - Slice moves: a slice turn inserted at one place and undone at another, wherever the moves in between leave
 *   the edges of that slice in the same cycle. The moves in between are turned by the slice.
 * - Equal sequences: halves of the 10-14 move sequences below that do nothing, in every orientation, mirrored,
 *   inverted and in both directions. Each one is checked on a cube when the table is built.
 *
 * Both are applied repeatedly (breadth-first), cancelling the whole solution after each one.
 *
 * - Left slices: half turns are replaced by fewer that solve all but one or two slices, e.g. most of a blockyfish by
 *   what completes it, and slice turns are then inserted to solve those.
 *
 * Only steps people can follow count: each changes few moves, with quarter turns of one axis unless it is very short.
 */

import type { ImprovementRule } from '@333fm/utils'
import { Algorithm, Cube } from 'insertionfinder'

import type { AnalysisImprovement } from '@/entities/submission-analyses.entity'

type ImprovementMethod = AnalysisImprovement['steps'][number]['method']
type SliceName = NonNullable<AnalysisImprovement['steps'][number]['slices']>[number]

const MAX_DEPTH = 4
const MAX_STATES = 1000
/** Moves a solution may temporarily grow by between two steps. */
const SLACK = 1
/** Moves a single step may change for people to follow it, and when quarter turns of several axes are among them. */
const MAX_CHANGED = 12
const MAX_CHANGED_MIXED = 7

/** `face * 4 + power` with faces U D R L F B and powers 1..3, as in insertionfinder. */
type Move = number

const FACES = 'UDRLFB'
const SUFFIXES = ['', '', '2', "'"]
const POWERS = [1, 2, 3]
const AXES = [0, 1, 2]
const SLICE_NAMES: SliceName[] = ['E', 'M', 'S']

const faceOf = (m: Move) => m >> 2
const powerOf = (m: Move) => m & 3
const axisOf = (m: Move) => m >> 3
const moveOf = (face: number, power: number): Move => (face << 2) | (power & 3)
const half = (face: number) => moveOf(face, 2)
const facesOf = (axis: number) => [axis * 2, axis * 2 + 1]
const inverseMove = (m: Move) => moveOf(faceOf(m), 4 - powerOf(m))
const invert = (s: Move[]) => s.map(inverseMove).reverse()
const keyOf = (s: Move[]) => String.fromCharCode(...s.map(m => 48 + m))
const render = (s: Move[]) => s.map(m => FACES[faceOf(m)] + SUFFIXES[powerOf(m)]).join(' ')
const parse = (s: string) => s.split(' ').map(t => moveOf(FACES.indexOf(t[0]), t[1] === '2' ? 2 : t[1] === "'" ? 3 : 1))

/** A face move, or a slice turn written as `SLICE + axis * 4 + power`, in the direction of the axis' first face. */
type Turn = number
const SLICE = 24
const sliceTurn = (axis: number, power: number): Turn => SLICE + axis * 4 + power
const isSlice = (t: Turn) => t >= SLICE
const turnAxis = (t: Turn) => (isSlice(t) ? (t - SLICE) >> 2 : axisOf(t))

/** Cancels everything that cancels and sorts parallel moves. */
function reduce(moves: Move[]): Move[] {
  const out: Move[] = []
  for (const m of moves) {
    let i = out.length - 1
    if (i > 0 && axisOf(out[i]) === axisOf(m) && faceOf(out[i]) !== faceOf(m)) i--
    if (i >= 0 && faceOf(out[i]) === faceOf(m)) {
      const power = (powerOf(out[i]) + powerOf(m)) & 3
      if (power) out[i] = moveOf(faceOf(m), power)
      else out.splice(i, 1)
    } else {
      out.push(m)
    }
  }
  for (let i = 0; i + 1 < out.length; i++) {
    if (axisOf(out[i]) === axisOf(out[i + 1]) && out[i] > out[i + 1]) {
      ;[out[i], out[i + 1]] = [out[i + 1], out[i]]
      i++
    }
  }
  return out
}

function cubeKey(moves: Move[]): string {
  const cube = new Cube()
  cube.twist(new Algorithm(render(moves)))
  return `${cube.getRawCorners().join()}|${cube.getRawEdges().join()}|${cube.placement}`
}

// ------------------------------------------------------------------------------------------ equal sequences

type Pair = [Move[], Move[]]

function perpendicularFaces(): [number, number][] {
  const faces = [0, 1, 2, 3, 4, 5]
  return faces.flatMap(x => faces.filter(y => x >> 1 !== y >> 1).map((y): [number, number] => [x, y]))
}

/**
 * Sequences that do nothing, by rule, one of each up to orientation, mirroring, inversion and where it starts. Any
 * part of one equals the rest inverted; the parts used are the halves, or nearly halves for odd lengths.
 */
const NULL_SEQUENCES: [ImprovementRule, ReplaceMethod, string[]][] = [
  [
    'R1',
    'replace',
    [
      "U2 R U2 L2 U R2 D2 R' D2 R2 U' L2",
      "U2 R U2 L2 U2 R2 D2 R' D2 R2 U2 L2",
      "U2 R2 U2 L2 U R2 D2 R2 D2 R2 U' L2",
      "U2 R U2 R2 D R2 U2 R' U2 R2 D' R2",
      "U2 R U2 R2 D2 R2 U2 R' U2 R2 D2 R2",
      "U2 R2 U2 R2 D R2 U2 R2 U2 R2 D' R2",
      "U2 R D2 L2 D R2 U2 R' D2 L2 D' R2",
      "U2 R D2 L2 D2 R2 U2 R' D2 L2 D2 R2",
    ],
  ],
  ['R2', 'replace', ["U2 R2 U' D2 R2 D2 R2 U2 L2 U' R2 U2 L2"]],
  [
    'R3',
    'replace',
    [
      "R2 F2 L2 U R2 F2 R2 L2 F2 L2 U' R2 F2 L2",
      "R2 F2 L2 U R2 B2 R2 L2 B2 L2 U' R2 F2 L2",
      "R2 F2 L2 U L2 F2 R2 L2 F2 R2 U' R2 F2 L2",
      "R2 F2 L2 U L2 B2 R2 L2 B2 R2 U' R2 F2 L2",
      "R2 F2 L2 U F2 R2 F2 B2 R2 B2 U' R2 F2 L2",
      "R2 F2 L2 U F2 L2 F2 B2 L2 B2 U' R2 F2 L2",
      "R2 F2 L2 U B2 R2 F2 B2 R2 F2 U' R2 F2 L2",
      "R2 F2 L2 U B2 L2 F2 B2 L2 F2 U' R2 F2 L2",
    ],
  ],
  ['R4', 'replace', ["U F2 B' D2 F2 B U' B' U F2 D2 F2 U' B"]],
  ['R5', 'replace', ["U B R F R' B' U' B U R F' R' U' B'", "U B R F2 R' B' U' B U R F2 R' U' B'"]],
  ['R6', 'replace', ["U B L' B' L U B' U' B L U' L'"]],
  ['R7', 'halfNull', ["U' F' U L F2 D F D' L' F2"]],
  ['R8', 'halfNull', ["B U' B' U R' U F R' F' R U' R"]],
  ['R9', 'halfNull', ["B D2 L B' L F U2 B' U2 L' B L' F' D2"]],
  // A quarter turn, half turns and a quarter turn equal to another, e.g. `R U2 R2 F2 L = L' U2 L2 F2 R'`: all of
  // them with up to four half turns. Only what inserting a slice doesn't do, e.g. not `R U2 R2 U2 R = L F2 R2 F2 R2 L'`.
  [
    'R10',
    'blockySlice',
    [
      "R U2 R2 U2 R' L F2 R2 F2 L'",
      "R' L2 F2 R2 F2 R2 L2 B2 R2 B2 R'",
      'F U2 R2 U2 F2 B2 D2 L2 D2 F B2',
      "F U2 R2 D2 F' B R2 U2 L2 B'",
      'F R2 D2 L2 F2 B2 R2 U2 L2 F B2',
      'R U2 R2 D2 R2 L2 U2 R2 D2 R L2',
      "R U2 R2 F2 D2 R' L B2 D2 R2 F2 L'",
      "U2 F' B' U2 B2 L2 F' B' L2 F2",
    ],
  ],
]

const MAX_ENCLOSED_HALVES = 4

/**
 * Every quarter turn, half turns and quarter turn equal to another, also those whose sequence that does nothing turns
 * a face twice, e.g. `R U2 R2 U2 R = L F2 R2 F2 R2 L'`.
 */
function enclosedHalves(): Pair[] {
  const quarters = [0, 1, 2, 3, 4, 5].flatMap(face => [moveOf(face, 1), moveOf(face, 3)])
  const byCube = new Map<string, Move[][]>()
  const extend = (halves: Move[]) => {
    for (const first of quarters)
      for (const last of quarters) {
        const moves = [first, ...halves, last]
        if (keyOf(reduce(moves)) !== keyOf(moves)) continue
        const key = cubeKey(moves)
        byCube.set(key, [...(byCube.get(key) ?? []), moves])
      }
    if (halves.length === MAX_ENCLOSED_HALVES) return
    for (const face of [0, 1, 2, 3, 4, 5])
      if (!halves.length || face >> 1 !== axisOf(halves[halves.length - 1])) extend([...halves, half(face)])
  }
  extend([])
  return [...byCube.values()].flatMap(same => same.flatMap((a, i) => same.slice(i + 1).map((b): Pair => [a, b])))
}

/** The sequence with its parallel moves in either order, those at the end and start too. */
function orders(moves: Move[]): Move[][] {
  let out = [moves]
  moves.forEach((m, i) => {
    const j = (i + 1) % moves.length
    if (axisOf(m) !== axisOf(moves[j]) || faceOf(m) === faceOf(moves[j])) return
    out = out.flatMap(s => {
      const swapped = [...s]
      ;[swapped[i], swapped[j]] = [s[j], s[i]]
      return [s, swapped]
    })
  })
  return out
}

/** Read from any move, the first (nearly) half of a sequence that does nothing equals the rest inverted. */
function halved(written: string): Pair[] {
  return orders(parse(written)).flatMap(moves => {
    const length = moves.length >> 1
    return moves.map((_, i): Pair => {
      const turned = [...moves.slice(i), ...moves.slice(0, i)]
      return [turned.slice(0, length), invert(turned.slice(length))]
    })
  })
}

/** The 48 symmetries, as face permutations; mirrored ones also invert the moves. */
function symmetries(): ((moves: Move[]) => Move[])[] {
  const generators = [
    [5, 4, 2, 3, 0, 1],
    [0, 1, 5, 4, 2, 3],
  ]
  const rotations = new Map<string, number[]>()
  const queue = [[0, 1, 2, 3, 4, 5]]
  while (queue.length) {
    const r = queue.pop()!
    if (rotations.has(r.join())) continue
    rotations.set(r.join(), r)
    queue.push(...generators.map(g => r.map(f => g[f])))
  }
  const mirror = [0, 1, 3, 2, 4, 5]
  return [...rotations.values()].flatMap(r => [
    (moves: Move[]) => moves.map(m => moveOf(r[faceOf(m)], powerOf(m))),
    (moves: Move[]) => moves.map(m => moveOf(r[mirror[faceOf(m)]], 4 - powerOf(m))),
  ])
}

type ReplaceMethod = Extract<ImprovementMethod, 'replace' | 'halfNull' | 'blockySlice'>

interface Replacement {
  moves: Move[]
  method: ReplaceMethod
  rule: ImprovementRule
}

interface Replacements {
  bySequence: Map<string, Replacement[]>
  maxLength: number
}

let replacements: Replacements | null = null

function buildReplacements(): Replacements {
  const bySequence = new Map<string, Replacement[]>()
  const seen = new Set<string>()
  const maps = symmetries()
  let maxLength = 0
  const add = (from: Move[], to: Move[], method: ReplaceMethod, rule: ImprovementRule) => {
    // Sequences of half turns only are left out: swapping them is what HTR finishes are searched for.
    if (from.every(m => powerOf(m) === 2)) return
    const key = keyOf(from)
    bySequence.set(key, [...(bySequence.get(key) ?? []), { moves: to, method, rule }])
    maxLength = Math.max(maxLength, from.length)
  }
  const addPair = (x: Move[], y: Move[], method: ReplaceMethod, rule: ImprovementRule) => {
    const [from, to] = [reduce(x), reduce(y)]
    const [k, l] = [keyOf(from), keyOf(to)]
    if (k === l || seen.has(`${k}>${l}`)) return
    seen.add(`${k}>${l}`)
    seen.add(`${l}>${k}`)
    if (cubeKey(from) !== cubeKey(to)) throw new Error(`Not equal: ${render(from)} = ${render(to)}`)
    // A blockyfish with a slice only where inserting a slice doesn't already do it.
    const bySlice = (a: Move[], b: Move[]) => withSlices(a, b.length).some(m => keyOf(m) === keyOf(b))
    if (method === 'blockySlice' && (bySlice(from, to) || bySlice(to, from))) return
    add(from, to, method, rule)
    add(to, from, method, rule)
  }
  for (const [rule, method, sequences] of NULL_SEQUENCES)
    for (const pair of sequences.flatMap(halved))
      for (const map of maps) {
        const [a, b] = pair.map(map)
        addPair(a, b, method, rule)
        addPair(invert(a), invert(b), method, rule)
      }
  for (const [a, b] of enclosedHalves()) addPair(a, b, 'blockySlice', 'R10')
  return { bySequence, maxLength }
}

const quarterAxes = (moves: Move[]) => new Set(moves.filter(m => powerOf(m) !== 2).map(axisOf)).size

/** Runs of parallel turns. */
function blocksOf(moves: Turn[]): Turn[][] {
  const blocks: Turn[][] = []
  for (const m of moves) {
    const last = blocks[blocks.length - 1]
    if (last && turnAxis(last[0]) === turnAxis(m)) last.push(m)
    else blocks.push([m])
  }
  return blocks
}

/** The ways a run at the edge of a window is split: all of it inside, or one of two parallel moves. */
const splits = (block: Move[]): [inside: Move[], outside: Move[]][] =>
  block.length === 1
    ? [[block, []]]
    : [
        [block, []],
        [[block[0]], [block[1]]],
        [[block[1]], [block[0]]],
      ]

function replaced(moves: Move[]): Replacement[] {
  const { bySequence, maxLength } = (replacements ??= buildReplacements())
  const blocks = blocksOf(moves)
  const out: Replacement[] = []
  blocks.forEach((block, start) => {
    const before = blocks.slice(0, start).flat()
    for (const [first, outsideBefore] of splits(block)) {
      const inside = [...first]
      for (let end = start + 1; end < blocks.length && inside.length < maxLength; end++) {
        for (const [last, outsideAfter] of splits(blocks[end])) {
          for (const { moves: to, method, rule } of bySequence.get(keyOf([...inside, ...last])) ?? [])
            out.push({
              moves: reduce([...before, ...outsideBefore, ...to, ...outsideAfter, ...blocks.slice(end + 1).flat()]),
              method,
              rule,
            })
        }
        inside.push(...blocks[end])
      }
    }
  })
  return out
}

// --------------------------------------------------------------------------------------------- slice moves

/** Outward direction of each face, x to the right, y up, z to the front. */
const NORMALS = [
  [0, 1, 0],
  [0, -1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
]
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
/** `v` turned a quarter clockwise, looking at the face with normal `n`. */
const turned = (v: number[], n: number[]) => {
  const along = dot(v, n)
  const cross = [v[1] * n[2] - v[2] * n[1], v[2] * n[0] - v[0] * n[2], v[0] * n[1] - v[1] * n[0]]
  return cross.map((c, i) => c + along * n[i])
}
const faceAt = (v: number[]) => NORMALS.findIndex(n => dot(n, v) === 1)

/** Edge stickers as `face * 6 + other face`. */
const STICKERS = perpendicularFaces().map(([a, b]) => a * 6 + b)
const turnSticker = (s: number, n: number[]) =>
  faceAt(turned(NORMALS[Math.floor(s / 6)], n)) * 6 + faceAt(turned(NORMALS[s % 6], n))

function powersOf(once: number[]): number[][] {
  const identity = once.map((_, i) => i)
  const twice = once.map(i => once[i])
  return [identity, once, twice, twice.map(i => once[i])]
}
const allStickers = (turn: (s: number) => number) => {
  const table = Array.from({ length: 36 }, (_, i) => i)
  for (const s of STICKERS) table[s] = turn(s)
  return table
}

/** Whether slice turns may be inserted around these moves: few enough, with quarter turns of one axis, as within DR. */
function insertable(between: Turn[]): boolean {
  const moves = between.filter(t => !isSlice(t))
  return moves.length <= MAX_CHANGED && quarterAxes(moves) <= 1
}

/** Where each move takes an edge sticker, by move. */
const MOVE_STICKERS: number[][] = NORMALS.flatMap((n, face) =>
  powersOf(allStickers(s => (Math.floor(s / 6) === face || s % 6 === face ? turnSticker(s, n) : s))),
)
/** Stickers of the four edges between the faces of each axis. */
const SLICE_STICKERS = AXES.map(axis => STICKERS.filter(s => Math.floor(s / 12) !== axis && (s % 6) >> 1 !== axis))
/** Where the slice of each axis takes a sticker, by quarter turns in the direction of the first face. */
const SLICE_TURNS = AXES.map(axis =>
  powersOf(allStickers(s => (SLICE_STICKERS[axis].includes(s) ? turnSticker(s, NORMALS[axis * 2]) : s))),
)
/** The face turned by a move written after turning the whole cube around each axis. */
const ROTATIONS = AXES.map(axis => powersOf(NORMALS.map(n => faceAt(turned(n, NORMALS[axis * 2])))))

/** The solution cut in two between any two moves, parallel ones in both orders. */
function cutsOf(moves: Move[]): [Move[], Move[]][] {
  const blocks = blocksOf(moves)
  const out: [Move[], Move[]][] = []
  blocks.forEach((block, i) => {
    const before = blocks.slice(0, i).flat()
    const after = blocks.slice(i + 1).flat()
    out.push([before, [...block, ...after]])
    if (block.length === 2) {
      out.push([
        [...before, block[0]],
        [block[1], ...after],
      ])
      out.push([
        [...before, block[1]],
        [block[0], ...after],
      ])
    }
  })
  return out
}

function withSlices(moves: Move[], maxLength: number): Move[][] {
  const out: Move[][] = []
  for (const [head, tail] of cutsOf(moves)) {
    const blocks = blocksOf(tail)
    for (const axis of AXES) {
      const stickers = SLICE_STICKERS[axis]
      const [a, b] = facesOf(axis)
      let positions = stickers
      let commutes = true
      blocks.forEach((block, i) => {
        const start = positions
        // Only moves around the axis so far: the slice commutes and nothing changes.
        commutes &&= axisOf(block[0]) === axis
        for (const [inside, outside] of splits(block)) {
          const reached = inside.reduce((at, m) => at.map(s => MOVE_STICKERS[m][s]), start)
          if (inside.length === block.length) positions = reached
          if (commutes) continue
          for (const p of POWERS) {
            const slice = SLICE_TURNS[axis][p]
            if (stickers.some((s, j) => reached[stickers.indexOf(slice[s])] !== slice[reached[j]])) continue
            const rotation = ROTATIONS[axis][4 - p]
            const middle = [...blocks.slice(0, i).flat(), ...inside]
            if (!insertable(middle)) continue
            const result = reduce([
              ...head,
              moveOf(a, 4 - p),
              moveOf(b, p),
              ...middle.map(m => moveOf(rotation[faceOf(m)], powerOf(m))),
              moveOf(a, p),
              moveOf(b, 4 - p),
              ...outside,
              ...blocks.slice(i + 1).flat(),
            ])
            if (result.length <= maxLength) out.push(result)
          }
        }
      })
    }
  }
  return out
}

// ------------------------------------------------------------------------------------------- leaving slices

const turnStickers = (t: Turn) => (isSlice(t) ? SLICE_TURNS[turnAxis(t)][powerOf(t)] : MOVE_STICKERS[t])

/** Which axes are turned over by a half turn of the whole cube, one bit each. */
type Flip = number
const flipFace = (face: number, flip: Flip) => face ^ ((flip >> (face >> 1)) & 1)
const flipMoves = (moves: Move[], flip: Flip) => moves.map(m => moveOf(flipFace(faceOf(m), flip), powerOf(m)))

/** Where half turns take a corner, given as one bit per axis: on the side of its first face or not. */
const moveCorner = (corner: number, halfTurns: Move[]) =>
  halfTurns.reduce((c, m) => {
    const axis = axisOf(m)
    return ((c >> axis) & 1) === (faceOf(m) & 1) ? c ^ (7 & ~(1 << axis)) : c
  }, corner)

const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7]
const MAX_LEAVING_LENGTH = 5
/** Slices left at once: one (LS) or two (DS). */
const MAX_LEFT_SLICES = 2

/** Half turns with the same key solve the same up to turning the cube and even permutations within the slices. */
function leavingKey(halfTurns: Move[]): string {
  const to = CORNERS.map(c => moveCorner(c, halfTurns))
  const parity = halfTurns.reduce((p, m) => p ^ (7 & ~(1 << axisOf(m))), 0)
  return `${to.map(c => c ^ to[0]).join('')}|${parity}`
}

let leavings: Map<string, Move[][]> | null = null

/** Shortest half-turn sequences by key. */
function buildLeavings(): Map<string, Move[][]> {
  const out = new Map<string, Move[][]>()
  let sequences: Move[][] = [[]]
  for (let length = 0; length <= MAX_LEAVING_LENGTH; length++) {
    for (const s of sequences) {
      const key = leavingKey(s)
      const same = out.get(key)
      if (!same) out.set(key, [s])
      else if (same[0].length === length) same.push(s)
    }
    sequences = sequences.flatMap(s =>
      [0, 1, 2, 3, 4, 5].filter(f => !s.length || f >> 1 !== axisOf(s[s.length - 1])).map(f => [...s, half(f)]),
    )
  }
  return out
}

interface Leaving {
  moves: Move[]
  /** How the cube ends up turned, compared with the solution it comes from. */
  flip: Flip
  /** Slice each edge sticker is in where the slices are left, by the place it has at the end. */
  slices: number[]
}

/** The solution with some of its half turns (e.g. most of a blockyfish) replaced by fewer that leave slices. */
function leavingSlices(moves: Move[], maxLength: number): Leaving[] {
  leavings ??= buildLeavings()
  const blocks = blocksOf(moves)
  const out = new Map<string, Leaving>()
  blocks.forEach((block, start) => {
    const before = blocks.slice(0, start).flat()
    for (const [first, outsideBefore] of splits(block)) {
      const inside = [...first]
      for (let end = start + 1; end < blocks.length && inside.every(m => powerOf(m) === 2); end++) {
        for (const [last, outsideAfter] of splits(blocks[end])) {
          const from = [...inside, ...last]
          if (last.some(m => powerOf(m) !== 2)) continue
          for (const to of leavings!.get(leavingKey(from)) ?? []) {
            if (to.length >= from.length) break
            const flip = moveCorner(0, from) ^ moveCorner(0, to)
            const after = [...outsideAfter, ...blocks.slice(end + 1).flat()]
            // Otherwise all the later moves would be written for a turned cube.
            if (keyOf(flipMoves(after, flip)) !== keyOf(after)) continue
            const result = reduce([...before, ...outsideBefore, ...to, ...after])
            if (result.length > maxLength) continue
            const slices: number[] = []
            compose(trace(after), FLIPPED_STICKERS[flip]).forEach((at, s) => (slices[at] = sliceAxisOf(s)))
            out.set(`${keyOf(result)}${flip}`, { moves: result, flip, slices })
          }
        }
        inside.push(...blocks[end])
      }
    }
  })
  return [...out.values()]
}

const REPRESENTATIVES = STICKERS.filter(s => Math.floor(s / 6) < s % 6)
const IDENTITY = Array.from({ length: 36 }, (_, i) => i)
function compose(first: number[], second: number[]): number[] {
  const out = new Array<number>(first.length)
  for (let i = 0; i < first.length; i++) out[i] = second[first[i]]
  return out
}
function invertTable(table: number[]): number[] {
  const out = new Array<number>(table.length)
  for (let i = 0; i < table.length; i++) out[table[i]] = i
  return out
}
function stickersKey(table: number[]): string {
  let key = ''
  for (const s of REPRESENTATIVES) key += String.fromCharCode(48 + table[s])
  return key
}
const trace = (turns: Turn[]) => turns.reduce((at, t) => compose(at, turnStickers(t)), IDENTITY)
/** By `Flip`. */
const FLIPPED_STICKERS = CORNERS.map(flip =>
  IDENTITY.map(s => flipFace(Math.floor(s / 6), flip) * 6 + flipFace(s % 6, flip)),
)
const sliceAxisOf = (sticker: number) => 3 - (Math.floor(sticker / 12) + ((sticker % 6) >> 1))

/**
 * Slice turns as face moves: the opposite turns of both faces, with the later moves turned by the slice. `faces` is
 * how the cube ends up turned.
 */
function renderTurns(turns: Turn[]): { moves: Move[]; faces: number[] } {
  let faces = [0, 1, 2, 3, 4, 5]
  const out: Move[] = []
  for (const t of turns) {
    if (isSlice(t)) {
      const [a, b] = facesOf(turnAxis(t))
      out.push(moveOf(faces[a], 4 - powerOf(t)), moveOf(faces[b], powerOf(t)))
      const rotation = ROTATIONS[turnAxis(t)][4 - powerOf(t)]
      faces = rotation.map(f => faces[f])
    } else {
      out.push(moveOf(faces[faceOf(t)], powerOf(t)))
    }
  }
  return { moves: reduce(out), faces }
}

/** A place to insert a slice turn, and what the turn does to the edges at the end of the solution. */
interface Cut {
  block: number
  before: Turn[]
  after: Turn[]
  axis: number
  power: number
  effect: number[]
}

function sliceCuts(blocks: Turn[][], end: number[]): Cut[] {
  const cuts: Cut[] = []
  let suffix = end
  for (let i = blocks.length; i >= 0; i--) {
    const block = blocks[i] ?? []
    const orders: [Turn[], Turn[]][] = [[[], block]]
    if (block.length === 2) orders.push([[block[0]], [block[1]]], [[block[1]], [block[0]]])
    for (const [before, after] of orders) {
      // A slice commutes with the moves around its axis: only the place before them counts.
      const around = [before.length ? block : blocks[i - 1]].map(b => b && turnAxis(b[0]))
      const toEnd = compose(trace(after), suffix)
      const fromEnd = invertTable(toEnd)
      for (const axis of AXES.filter(a => !around.includes(a)))
        for (const power of POWERS) {
          const effect = compose(compose(fromEnd, SLICE_TURNS[axis][power]), toEnd)
          cuts.push({ block: i, before, after, axis, power, effect })
        }
    }
    suffix = compose(trace(block), suffix)
  }
  return cuts
}

const leftAxes = (left: number[], slices: number[]) =>
  AXES.filter(axis => STICKERS.some(s => slices[s] === axis && left[s] !== s))

/**
 * Solves the slices left by `turns`, each with one or two slice turns. Every result lists the solution after each
 * slice. `start` tells where the edges of the scramble are.
 */
function insertSlices(turns: Turn[], start: number[], leaving: Leaving, maxLength: number): Move[][][] {
  const { flip, slices } = leaving
  const end = FLIPPED_STICKERS[flip]
  const left = compose(compose(start, trace(turns)), end)
  const axes = leftAxes(left, slices)
  if (!axes.length || axes.length > MAX_LEFT_SLICES) return []
  const blocks = blocksOf(turns)
  const cuts = sliceCuts(blocks, end)
  const byEffect = new Map<string, Cut[]>()
  for (const cut of cuts) {
    const key = `${cut.axis}${stickersKey(cut.effect)}`
    const same = byEffect.get(key)
    if (same) same.push(cut)
    else byEffect.set(key, [cut])
  }
  const out: Move[][][] = []
  const seen = new Set<string>()
  const undone = invertTable(left)
  for (const solved of axes) {
    const last = axes.length === 1
    const needed = compose(
      undone,
      left.map((to, s) => (slices[s] === solved ? s : to)),
    )
    const insert = (inserted: Cut[]) => {
      const [from, to] = inserted
      const between = [...from.after, ...blocks.slice(from.block + 1, to?.block).flat(), ...(to?.before ?? [])]
      if (!insertable(between)) return
      const result = blocks.flatMap((block, i) => {
        const cut = inserted.find(c => c.block === i)
        return cut ? [...cut.before, sliceTurn(cut.axis, cut.power), ...cut.after] : block
      })
      for (const cut of inserted) if (cut.block === blocks.length) result.push(sliceTurn(cut.axis, cut.power))
      const { moves, faces } = renderTurns(result)
      const key = `${keyOf(moves)}${faces.join('')}`
      if (moves.length > maxLength || seen.has(key)) return
      seen.add(key)
      if (!last) out.push(...insertSlices(result, start, leaving, maxLength).map(rest => [moves, ...rest]))
      // The centers have to be solved too.
      else if (faces.every((f, i) => f === flipFace(i, flip))) out.push([moves])
    }
    const neededKey = stickersKey(needed)
    for (const axis of AXES) for (const cut of byEffect.get(`${axis}${neededKey}`) ?? []) insert([cut])
    for (const first of cuts) {
      const rest = stickersKey(compose(invertTable(first.effect), needed))
      for (const second of byEffect.get(`${first.axis}${rest}`) ?? [])
        if (second.block > first.block && !((first.power + second.power) & 1)) insert([first, second])
    }
  }
  return out
}

// -------------------------------------------------------------------------------------------------- search

/** Takes the moves both runs of parallel moves share out of them; whether nothing is left of either. */
function dropShared(a: Move[], b: Move[]): boolean {
  if (axisOf(a[0]) !== axisOf(b[0])) return false
  for (const m of [...a]) {
    if (!b.includes(m)) continue
    a.splice(a.indexOf(m), 1)
    b.splice(b.indexOf(m), 1)
  }
  return !a.length && !b.length
}

interface Change {
  from: Move[]
  to: Move[]
}

/** The part that changes. Parallel moves commute, so those that stay are left out wherever they are written. */
function difference(from: Move[], to: Move[]): Change {
  const a = blocksOf(from)
  const b = blocksOf(to)
  while (a.length && b.length && dropShared(a[0], b[0])) {
    a.shift()
    b.shift()
  }
  // The first runs may be partly dropped, or gone on one side only.
  const [x, y] = [a, b].map(blocks => blocks.filter(block => block.length))
  while (x.length && y.length && dropShared(x[x.length - 1], y[y.length - 1])) {
    x.pop()
    y.pop()
  }
  return { from: x.flat(), to: y.flat() }
}

const clear = ({ from, to }: Change) =>
  Math.max(from.length, to.length) <= (quarterAxes([...from, ...to]) > 1 ? MAX_CHANGED_MIXED : MAX_CHANGED)

interface State {
  moves: Move[]
  method: ImprovementMethod | null
  rule?: ImprovementRule
  previous: State | null
  slices?: SliceName[]
  /** Not solved yet: slices are left. */
  unsolved?: boolean
}

/**
 * Shortest solution reached by `withSlices` and `replaced`, or `start`. Solutions may grow by `slack` in between.
 * `blockySlice` replacements are many and would use up the states before longer paths are reached without them.
 */
function searchWithin(start: State, slack: number, blockySlice: boolean): State {
  const seen = new Set([keyOf(start.moves)])
  const maxLength = start.moves.length + slack
  let best = start
  let frontier = [start]
  for (let depth = 0; depth < MAX_DEPTH && frontier.length && seen.size < MAX_STATES; depth++) {
    const next: State[] = []
    for (const state of frontier) {
      const add = (moves: Move[], method: ImprovementMethod, rule?: ImprovementRule) => {
        const key = keyOf(moves)
        if (moves.length > maxLength || seen.size >= MAX_STATES || seen.has(key)) return
        if (!clear(difference(state.moves, moves))) return
        seen.add(key)
        const found = { moves, method, rule, previous: state }
        if (moves.length < best.moves.length) best = found
        next.push(found)
      }
      for (const moves of withSlices(state.moves, maxLength)) add(moves, 'slice')
      for (const r of replaced(state.moves))
        if (blockySlice || r.method !== 'blockySlice') add(r.moves, r.method, r.rule)
    }
    frontier = next
  }
  return best
}

interface Step extends Change {
  method: ImprovementMethod
  methods?: ImprovementMethod[]
  rules?: ImprovementRule[]
  slices?: SliceName[]
  moves: number
}

/** The steps to a solution; one that makes it longer is told together with those that make up for it. */
function stepsTo(state: State): Step[] {
  const path: State[] = []
  for (let s: State | null = state; s; s = s.previous) path.unshift(s)
  const steps: Step[] = []
  let from = path[0]
  let methods = new Set<ImprovementMethod>()
  let rules = new Set<ImprovementRule>()
  let limit = from.moves.length
  for (const s of path.slice(1)) {
    methods.add(s.method!)
    if (s.rule) rules.add(s.rule)
    if (s.moves.length > limit) continue
    const method = methods.size === 1 ? s.method! : 'replace'
    const mixed = methods.size === 1 ? {} : { methods: [...methods] }
    const ruled = rules.size ? { rules: [...rules] } : {}
    const slices = method === 'leave' ? { slices: s.slices } : {}
    steps.push({ method, ...mixed, ...ruled, ...slices, ...difference(from.moves, s.moves), moves: s.moves.length })
    // Slices still to insert cost moves, up to the length before leaving them.
    if (!s.unsolved) limit = s.moves.length
    from = s
    methods = new Set()
    rules = new Set()
  }
  return steps
}

/** `searchWithin` with and without `blockySlice`, without growing when the steps told together change too much. */
function search(start: State): State {
  const [without, withBlockySlice] = [false, true].map(blockySlice => {
    const best = searchWithin(start, SLACK, blockySlice)
    return stepsTo(best).every(clear) ? best : searchWithin(start, 0, blockySlice)
  })
  return withBlockySlice.moves.length < without.moves.length ? withBlockySlice : without
}

/** Shortest solution reached by leaving slices and inserting them, or `state`. */
function leaveAndInsert(state: State): State {
  const start = invertTable(trace(state.moves))
  let best = state
  let bestScore = [state.moves.length, 0, 0]
  const shorter = state.moves.length - 1
  for (const leaving of leavingSlices(state.moves, shorter).sort((a, b) => a.moves.length - b.moves.length)) {
    const left = compose(compose(start, trace(leaving.moves)), FLIPPED_STICKERS[leaving.flip])
    const skeleton: State = {
      moves: leaving.moves,
      method: 'leave',
      previous: state,
      unsolved: true,
      slices: leftAxes(left, leaving.slices).map(axis => SLICE_NAMES[axis]),
    }
    for (const solutions of insertSlices(leaving.moves, start, leaving, Math.min(shorter, best.moves.length))) {
      const found = solutions.reduce<State>(
        (previous, moves, i) => ({ moves, method: 'slice', previous, unsolved: i < solutions.length - 1 }),
        skeleton,
      )
      // Of the shortest ones, the easiest to follow: fewest slices, then smallest changes.
      const changes = [state.moves, leaving.moves, ...solutions]
      const differences = changes.slice(1).map((moves, i) => difference(changes[i], moves))
      if (!differences.every(clear)) continue
      const size = differences.reduce((sum, { from, to }) => sum + from.length + to.length, 0)
      const score = [found.moves.length, solutions.length, size]
      const at = score.findIndex((n, i) => n !== bestScore[i])
      if (at < 0 || score[at] > bestScore[at]) continue
      best = found
      bestScore = score
    }
  }
  return best
}

/** Alternates both searches as long as they find something shorter. */
function improve(start: State): State {
  let best = start
  for (;;) {
    const next = search(leaveAndInsert(best))
    if (next.moves.length >= best.moves.length) return best
    best = next
  }
}

const told = ({ from, to, ...step }: Step) => ({ ...step, from: render(from), to: render(to) })

/** Shortest solution found for a full solve; null when none is shorter or the solution doesn't solve the scramble. */
export function improveSolution(scramble: string, solution: string): AnalysisImprovement | null {
  let original: Move[]
  const solves = (moves: Move[]) => {
    const cube = new Cube()
    cube.twist(new Algorithm(scramble))
    cube.twist(new Algorithm(render(moves)))
    return cube.isSolved()
  }
  try {
    const algorithm = new Algorithm(
      solution
        .replace(/[‘’`′]/g, "'")
        .split('\n')
        .map(line => line.split('//')[0])
        .join(' '),
    )
    algorithm.clearFlags(0)
    original = reduce([...algorithm.twists])
    if (!original.length || !solves(original)) return null
  } catch {
    return null
  }

  const start: State = { moves: original, method: null, previous: null }
  const [{ best, steps }] = [search(start), leaveAndInsert(start)]
    .filter((s, i) => i === 0 || s !== start)
    .map(s => {
      const best = improve(s)
      return { best, steps: stepsTo(best) }
    })
    .sort((a, b) => a.best.moves.length - b.best.moves.length || a.steps.length - b.steps.length)
  if (best === start || !solves(best.moves)) return null
  return {
    solution: render(best.moves),
    moves: best.moves.length,
    originalMoves: original.length,
    steps: steps.map(told),
  }
}
