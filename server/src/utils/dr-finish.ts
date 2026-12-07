/**
 * Optimal finish of a DR-UD state within <U, D, R2, L2, F2, B2>, or of an HTR state within half turns.
 *
 * IDA* over (corner permutation, U/D-layer edge permutation, E-slice permutation) with two pruning tables,
 * corners × E-slice and U/D edges × E-slice (967,680 entries each).
 */

import { Algorithm, Cube } from 'insertionfinder'

const MOVES = ['U', 'U2', "U'", 'D', 'D2', "D'", 'R2', 'L2', 'F2', 'B2']
const FACE = [0, 0, 0, 1, 1, 1, 2, 3, 4, 5]
const HALF_TURNS = [1, 4, 6, 7, 8, 9]
const ALL_MOVES = MOVES.map((_, i) => i)
const N8 = 40320
const N4 = 24

function rank(perm: number[]): number {
  let r = 0
  for (let i = 0; i < perm.length; i++) {
    let smaller = 0
    for (let j = i + 1; j < perm.length; j++) if (perm[j] < perm[i]) smaller++
    r = r * (perm.length - i) + smaller
  }
  return r
}

function unrank(r: number, n: number, offset: number): number[] {
  const digits: number[] = new Array(n)
  for (let i = n - 1; i >= 0; i--) {
    digits[i] = r % (n - i)
    r = Math.floor(r / (n - i))
  }
  const pool = Array.from({ length: n }, (_, i) => i + offset)
  return digits.map(d => pool.splice(d, 1)[0])
}

interface Tables {
  cornerMove: Uint16Array
  edgeMove: Uint16Array
  sliceMove: Uint8Array
  pruneCorner: Uint8Array
  pruneEdge: Uint8Array
}

let tables: Tables | null = null

const IDENTITY = Array.from({ length: 12 }, (_, i) => i)
const TWISTS = MOVES.map(m => new Algorithm(m))

/** Coordinate after each move, read back from insertionfinder so the cubie convention always matches. */
function moveTable(size: number, read: (cube: Cube) => number, build: (r: number) => Cube): Uint16Array {
  const table = new Uint16Array(size * MOVES.length)
  for (let r = 0; r < size; r++) {
    for (let m = 0; m < MOVES.length; m++) {
      const cube = build(r)
      cube.twist(TWISTS[m])
      table[r * MOVES.length + m] = read(cube)
    }
  }
  return table
}

function cubeOf(corners: number[], edges: number[]): Cube {
  return Cube.fromCubieCube(
    corners.map(c => c * 3),
    edges.map(e => e * 2),
    0,
  )
}

const cornerCoord = (cube: Cube) => rank(cube.getRawCorners().map(c => Math.floor(c / 3)))
const edgeCoord = (cube: Cube) =>
  rank(
    cube
      .getRawEdges()
      .slice(0, 8)
      .map(e => e >> 1),
  )
const sliceCoord = (cube: Cube) =>
  rank(
    cube
      .getRawEdges()
      .slice(8)
      .map(e => e >> 1),
  )

function pruneTable(size: number, move: Uint16Array, sliceMove: Uint8Array): Uint8Array {
  const prune = new Uint8Array(size * N4).fill(255)
  prune[0] = 0
  let frontier = [0]
  for (let depth = 0; frontier.length; depth++) {
    const next: number[] = []
    for (const index of frontier) {
      const p = Math.floor(index / N4)
      const s = index % N4
      for (let m = 0; m < MOVES.length; m++) {
        const target = move[p * MOVES.length + m] * N4 + sliceMove[s * MOVES.length + m]
        if (prune[target] === 255) {
          prune[target] = depth + 1
          next.push(target)
        }
      }
    }
    frontier = next
  }
  return prune
}

function getTables(): Tables {
  if (tables) return tables
  const cornerMove = moveTable(N8, cornerCoord, r => cubeOf(unrank(r, 8, 0), IDENTITY))
  const edgeMove = moveTable(N8, edgeCoord, r => cubeOf(IDENTITY.slice(0, 8), [...unrank(r, 8, 0), 8, 9, 10, 11]))
  const sliceMove = Uint8Array.from(
    moveTable(N4, sliceCoord, r => cubeOf(IDENTITY.slice(0, 8), [...IDENTITY.slice(0, 8), ...unrank(r, 4, 8)])),
  )
  tables = {
    cornerMove,
    edgeMove,
    sliceMove,
    pruneCorner: pruneTable(N8, cornerMove, sliceMove),
    pruneEdge: pruneTable(N8, edgeMove, sliceMove),
  }
  return tables
}

export interface FinishSolution {
  length: number
  moves: string[]
}

class Timeout extends Error {}

interface Search {
  /** Lower bound of the finish length. */
  start: number
  /**
   * Visits the finishes of exactly `depth` moves until `visit` returns true; true if it did.
   * Throws `Timeout` past `deadline`.
   */
  run: (depth: number, deadline: number, visit: (moves: string[]) => boolean) => boolean
}

/** Search from `cube`, which must be a DR-UD state (an HTR state with `halfTurnsOnly`); null when it is not. */
function finishSearch(cube: Cube, halfTurnsOnly: boolean): Search | null {
  const rawCorners = cube.getRawCorners()
  const rawEdges = cube.getRawEdges()
  if (rawCorners.some(c => c % 3) || rawEdges.some((e, i) => e & 1 || e >> 1 >= 8 !== i >= 8)) return null
  const t = getTables()
  const c0 = cornerCoord(cube)
  const e0 = edgeCoord(cube)
  const s0 = sliceCoord(cube)
  const moves = halfTurnsOnly ? HALF_TURNS : ALL_MOVES
  return {
    start: Math.max(t.pruneCorner[c0 * N4 + s0], t.pruneEdge[e0 * N4 + s0]),
    run(depth, deadline, visit) {
      const path: number[] = []
      let nodes = 0
      const search = (c: number, e: number, s: number, left: number, lastFace: number): boolean => {
        if (left === 0) return c === 0 && e === 0 && s === 0 && visit(path.map(m => MOVES[m]))
        if (++nodes % 65536 === 0 && Date.now() > deadline) throw new Timeout()
        for (const m of moves) {
          const face = FACE[m]
          // Same face twice, or opposite faces in descending order, are redundant.
          if (face === lastFace || (face >> 1 === lastFace >> 1 && face < lastFace)) continue
          const nc = t.cornerMove[c * MOVES.length + m]
          const ne = t.edgeMove[e * MOVES.length + m]
          const ns = t.sliceMove[s * MOVES.length + m]
          if (Math.max(t.pruneCorner[nc * N4 + ns], t.pruneEdge[ne * N4 + ns]) >= left) continue
          path.push(m)
          if (search(nc, ne, ns, left - 1, face)) return true
          path.pop()
        }
        return false
      }
      return search(c0, e0, s0, depth, -1)
    },
  }
}

/**
 * Optimal finish of `cube`, which must be a DR-UD state (an HTR state with `halfTurnsOnly`).
 * Returns null if the state is not in the group or the search exceeds `timeLimit` ms.
 */
export function solveDRFinish(
  cube: Cube,
  { halfTurnsOnly = false, timeLimit = 3000, maxDepth = 20 } = {},
): FinishSolution | null {
  const search = finishSearch(cube, halfTurnsOnly)
  if (!search) return null
  const deadline = Date.now() + timeLimit
  let found: string[] | null = null
  try {
    for (let depth = search.start; depth <= maxDepth; depth++) {
      if (search.run(depth, deadline, moves => !!(found = moves))) return { length: depth, moves: found! }
    }
  } catch (e) {
    if (e instanceof Timeout) return null
    throw e
  }
  return null
}

/**
 * Every finish of `cube` with exactly `depth` moves (no two moves on one face, opposite faces in face order),
 * at most `limit` of them. Null if the state is not in the group or the search passes `deadline`.
 */
export function solveDRFinishAll(
  cube: Cube,
  depth: number,
  { halfTurnsOnly = false, deadline = Date.now() + 3000, limit = 500 } = {},
): string[][] | null {
  const search = finishSearch(cube, halfTurnsOnly)
  if (!search) return null
  if (depth < search.start) return []
  const all: string[][] = []
  try {
    search.run(depth, deadline, moves => all.push(moves) >= limit)
  } catch (e) {
    if (e instanceof Timeout) return null
    throw e
  }
  return all
}
