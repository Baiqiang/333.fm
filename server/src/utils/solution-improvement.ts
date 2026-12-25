/**
 * Shorter solutions reached by inserting slice moves or by swapping a part for an equal sequence that cancels.
 *
 * - Slice moves: a slice turn inserted at one place and undone at another, wherever the moves in between leave
 *   the edges of that slice in the same cycle. The moves in between are turned by the slice.
 * - Equal sequences: the 5-7 move identities below, in every orientation, mirrored, inverted and in both
 *   directions. Each one is checked on a cube when the table is built.
 *
 * Both are applied repeatedly (breadth-first), cancelling the whole solution after each one.
 */

import { Algorithm, Cube } from 'insertionfinder'

import type { AnalysisImprovement } from '@/entities/submission-analyses.entity'

type ImprovementMethod = AnalysisImprovement['steps'][number]['method']

const MAX_DEPTH = 4
const MAX_STATES = 1000
/** Moves a solution may temporarily grow by between two steps. */
const SLACK = 1

/** `face * 4 + power` with faces U D R L F B and powers 1..3, as in insertionfinder. */
type Move = number

const FACES = 'UDRLFB'
const SUFFIXES = ['', '', '2', "'"]
const QUARTERS = [1, 3]
const POWERS = [1, 2, 3]
const AXES = [0, 1, 2]

const faceOf = (m: Move) => m >> 2
const powerOf = (m: Move) => m & 3
const axisOf = (m: Move) => m >> 3
const moveOf = (face: number, power: number): Move => (face << 2) | (power & 3)
const half = (face: number) => moveOf(face, 2)
const opposite = (face: number) => face ^ 1
const facesOf = (axis: number) => [axis * 2, axis * 2 + 1]
const inverseMove = (m: Move) => moveOf(faceOf(m), 4 - powerOf(m))
const invert = (s: Move[]) => s.map(inverseMove).reverse()
const keyOf = (s: Move[]) => String.fromCharCode(...s.map(m => 48 + m))
const render = (s: Move[]) => s.map(m => FACES[faceOf(m)] + SUFFIXES[powerOf(m)]).join(' ')
const parse = (s: string) => s.split(' ').map(t => moveOf(FACES.indexOf(t[0]), t[1] === '2' ? 2 : t[1] === "'" ? 3 : 1))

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

/** `[X2 Y X2] [Y2 X Y2]` swapped, where exactly one of the two pairs of neighbours turns the same face. */
function swappedTriples(): Pair[] {
  const out: Pair[] = []
  const bits = [0, 1]
  for (const a of AXES)
    for (const b of AXES.filter(axis => axis !== a))
      for (const x1 of facesOf(a))
        for (const x2 of facesOf(a))
          for (const y1 of facesOf(b))
            for (const y3 of facesOf(b))
              for (const same of bits) {
                const y2 = same ? y1 : opposite(y1)
                const x3 = same ? opposite(x2) : x2
                for (const p of POWERS)
                  for (const q of POWERS) {
                    const swap = (moves: Move[], turned: boolean) =>
                      turned ? [half(opposite(faceOf(moves[0]))), moves[1], half(opposite(faceOf(moves[2])))] : moves
                    const first = [half(x1), moveOf(y1, p), half(x2)]
                    const second = [half(y2), moveOf(x3, q), half(y3)]
                    out.push([
                      [...first, ...second],
                      [...swap(second, x1 !== x2), ...swap(first, y2 !== y3)],
                    ])
                  }
              }
  return out
}

function facePairIdentities(): Pair[] {
  return perpendicularFaces().flatMap(([x, y]) => {
    const [x2, y2, ox2, oy2] = [half(x), half(y), half(opposite(x)), half(opposite(y))]
    const out: Pair[] = []
    for (const p of QUARTERS) {
      const turn = moveOf(x, p)
      out.push([
        [turn, y2, turn, ox2, turn, oy2],
        [turn, oy2, turn, ox2, turn, y2],
      ])
      // A H A = B H B with A = X2 Y2 X̄2 and B = Ȳ2 X2 Y2.
      for (const face of [x, y]) {
        const middle = moveOf(face, p)
        out.push([
          [x2, y2, ox2, middle, x2, y2, ox2],
          [oy2, x2, y2, middle, oy2, x2, y2],
        ])
      }
    }
    for (const p of POWERS)
      for (const q of POWERS) {
        const five = [x2, oy2, moveOf(x, p), y2, ox2]
        out.push([
          [...five, moveOf(y, q)],
          [moveOf(y, q), ...five],
        ])
      }
    return out
  })
}

/** `[X2 Y2 X̄2] Z [X2 Y2 X̄2]` with both triples reversed. */
function reversedTriples(): Pair[] {
  const out: Pair[] = []
  for (const axis of AXES) {
    const triples = perpendicularFaces()
      .filter(([x, y]) => x >> 1 !== axis && y >> 1 !== axis)
      .map(([x, y]) => [half(x), half(y), half(opposite(x))])
    for (const face of facesOf(axis))
      for (const p of QUARTERS)
        for (const a of triples)
          for (const b of triples)
            out.push([
              [...a, moveOf(face, p), ...b],
              [...invert(a), moveOf(face, p), ...invert(b)],
            ])
  }
  return out
}

function writtenIdentities(): Pair[] {
  const conjugates = [
    ["U B'", 'F2 D2 F2'],
    ["U B'", 'D2 F2 D2'],
    ["U' B", 'F2 D2 F2'],
    ["U' B", 'D2 F2 D2'],
    ...['', '2', "'"].flatMap(p => [
      ['U B', `R F${p} R'`],
      ['U B', `L D${p} L'`],
      ["U' B'", `R' D${p} R`],
      ["U' B'", `L' F${p} L`],
    ]),
  ].map(([setup, middle]): Pair => {
    const [x, y] = parse(setup)
    return [
      [x, y, ...parse(middle), inverseMove(y), inverseMove(x)],
      [y, x, ...parse(middle), inverseMove(x), inverseMove(y)],
    ]
  })
  const others = [
    ["U B L' B' L U", "L U L' B' U B"],
    ["U B U' L' B L", "B L U' L' U B"],
    ["U2 F' B' U2 B2", 'F2 L2 F B L2'],
    ['U2 F B U2 B2', "F2 R2 F' B' R2"],
  ].map(([a, b]): Pair => [parse(a), parse(b)])
  return [...conjugates, ...others]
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

interface Replacements {
  bySequence: Map<string, Move[][]>
  maxLength: number
}

let replacements: Replacements | null = null

function buildReplacements(): Replacements {
  const bySequence = new Map<string, Move[][]>()
  const seen = new Set<string>()
  const maps = symmetries()
  let maxLength = 0
  const add = (from: Move[], to: Move[]) => {
    // Sequences of half turns only are left out: swapping them is what HTR finishes are searched for.
    if (from.every(m => powerOf(m) === 2)) return
    const key = keyOf(from)
    bySequence.set(key, [...(bySequence.get(key) ?? []), to])
    maxLength = Math.max(maxLength, from.length)
  }
  for (const pair of [...swappedTriples(), ...facePairIdentities(), ...reversedTriples(), ...writtenIdentities()]) {
    for (const map of maps) {
      const [a, b] = pair.map(map)
      for (const [x, y] of [
        [a, b],
        [invert(a), invert(b)],
      ]) {
        const [from, to] = [reduce(x), reduce(y)]
        const [k, l] = [keyOf(from), keyOf(to)]
        if (k === l || seen.has(`${k}>${l}`)) continue
        seen.add(`${k}>${l}`)
        seen.add(`${l}>${k}`)
        if (cubeKey(from) !== cubeKey(to)) throw new Error(`Not equal: ${render(from)} = ${render(to)}`)
        add(from, to)
        add(to, from)
      }
    }
  }
  return { bySequence, maxLength }
}

/** Runs of parallel moves. */
function blocksOf(moves: Move[]): Move[][] {
  const blocks: Move[][] = []
  for (const m of moves) {
    const last = blocks[blocks.length - 1]
    if (last && axisOf(last[0]) === axisOf(m)) last.push(m)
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

function replaced(moves: Move[]): Move[][] {
  const { bySequence, maxLength } = (replacements ??= buildReplacements())
  const blocks = blocksOf(moves)
  const out: Move[][] = []
  blocks.forEach((block, start) => {
    const before = blocks.slice(0, start).flat()
    for (const [first, outsideBefore] of splits(block)) {
      const inside = [...first]
      for (let end = start + 1; end < blocks.length && inside.length < maxLength; end++) {
        for (const [last, outsideAfter] of splits(blocks[end])) {
          for (const to of bySequence.get(keyOf([...inside, ...last])) ?? [])
            out.push(reduce([...before, ...outsideBefore, ...to, ...outsideAfter, ...blocks.slice(end + 1).flat()]))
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

// -------------------------------------------------------------------------------------------------- search

function difference(from: Move[], to: Move[]): { from: string; to: string } {
  let start = 0
  while (start < Math.min(from.length, to.length) && from[start] === to[start]) start++
  let end = 0
  while (end < Math.min(from.length, to.length) - start && from[from.length - 1 - end] === to[to.length - 1 - end])
    end++
  return { from: render(from.slice(start, from.length - end)), to: render(to.slice(start, to.length - end)) }
}

interface State {
  moves: Move[]
  method: ImprovementMethod | null
  previous: State | null
}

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
  const seen = new Set([keyOf(original)])
  const maxLength = original.length + SLACK
  let best = start
  let frontier = [start]
  for (let depth = 0; depth < MAX_DEPTH && frontier.length && seen.size < MAX_STATES; depth++) {
    const next: State[] = []
    for (const state of frontier) {
      const add = (method: ImprovementMethod) => (moves: Move[]) => {
        const key = keyOf(moves)
        if (moves.length > maxLength || seen.size >= MAX_STATES || seen.has(key)) return
        seen.add(key)
        const found = { moves, method, previous: state }
        if (moves.length < best.moves.length) best = found
        next.push(found)
      }
      withSlices(state.moves, maxLength).forEach(add('slice'))
      replaced(state.moves).forEach(add('replace'))
    }
    frontier = next
  }
  if (best === start || !solves(best.moves)) return null

  const steps: AnalysisImprovement['steps'] = []
  for (let s = best; s.previous; s = s.previous)
    steps.unshift({ method: s.method!, ...difference(s.previous.moves, s.moves), moves: s.moves.length })
  return { solution: render(best.moves), moves: best.moves.length, originalMoves: original.length, steps }
}
