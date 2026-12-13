/**
 * Optimal DR-UD from an EO-FB state within <U, D, R, L, F2, B2>.
 *
 * With EO kept, DR only depends on corner orientation (2187) and the E-slice edge positions (495), so a full
 * breadth-first table over both gives the exact distance.
 */

import { Algorithm, Cube } from 'insertionfinder'

const MOVES = ['U', 'U2', "U'", 'D', 'D2', "D'", 'R', 'R2', "R'", 'L', 'L2', "L'", 'F2', 'B2']
const N_CO = 2187
const N_SLICE = 495

const BINOMIAL = Array.from({ length: 13 }, (_, n) => {
  const row = [1]
  for (let k = 1; k <= n; k++) row.push((row[k - 1] * (n - k + 1)) / k)
  return row
})

// insertionfinder's raw arrays are indexed by piece and hold its position, so read the orientation at each
// position and the positions taken by the E-slice pieces.
function coCoord(cube: Cube): number {
  const ori = new Array<number>(8)
  for (const c of cube.getRawCorners()) ori[Math.floor(c / 3)] = c % 3
  return ori.slice(0, 7).reduce((r, o) => r * 3 + o, 0)
}

function sliceCoord(cube: Cube): number {
  const occupied = new Array<boolean>(12).fill(false)
  for (const e of cube.getRawEdges().slice(8)) occupied[e >> 1] = true
  let r = 0
  let k = 4
  for (let i = 11; i >= 0 && k > 0; i--) {
    if (occupied[i]) k--
    else r += BINOMIAL[i][k - 1] ?? 0
  }
  return r
}

function cubeOfCo(r: number): Cube {
  const ori = new Array<number>(8).fill(0)
  for (let i = 6; i >= 0; i--) {
    ori[i] = r % 3
    r = Math.floor(r / 3)
  }
  ori[7] = (3 - (ori.reduce((a, b) => a + b, 0) % 3)) % 3
  return Cube.fromCubieCube(
    ori.map((o, i) => i * 3 + o),
    Array.from({ length: 12 }, (_, i) => i * 2),
    0,
  )
}

function cubeOfSlice(r: number): Cube {
  const edges = new Array<number>(12)
  let k = 4
  let slice = 11
  let other = 7
  for (let i = 11; i >= 0; i--) {
    const c = k > 0 ? (BINOMIAL[i][k - 1] ?? 0) : 0
    if (k > 0 && r < c) {
      edges[slice--] = i
      k--
    } else {
      r -= c
      edges[other--] = i
    }
  }
  return Cube.fromCubieCube(
    Array.from({ length: 8 }, (_, i) => i * 3),
    edges.map(e => e * 2),
    0,
  )
}

interface Tables {
  coMove: Uint16Array
  sliceMove: Uint16Array
  distance: Uint8Array
}

let tables: Tables | null = null

function getTables(): Tables {
  if (tables) return tables
  const twists = MOVES.map(m => {
    const alg = new Algorithm(m)
    return (c: Cube) => {
      c.twist(alg)
      return c
    }
  })
  const moveTable = (size: number, build: (r: number) => Cube, read: (c: Cube) => number) => {
    const table = new Uint16Array(size * MOVES.length)
    for (let r = 0; r < size; r++) {
      for (let m = 0; m < MOVES.length; m++) table[r * MOVES.length + m] = read(twists[m](build(r)))
    }
    return table
  }
  const coMove = moveTable(N_CO, cubeOfCo, coCoord)
  const sliceMove = moveTable(N_SLICE, cubeOfSlice, sliceCoord)
  const distance = new Uint8Array(N_CO * N_SLICE).fill(255)
  distance[0] = 0
  let frontier = [0]
  for (let depth = 0; frontier.length; depth++) {
    const next: number[] = []
    for (const index of frontier) {
      const co = Math.floor(index / N_SLICE)
      const slice = index % N_SLICE
      for (let m = 0; m < MOVES.length; m++) {
        const target = coMove[co * MOVES.length + m] * N_SLICE + sliceMove[slice * MOVES.length + m]
        if (distance[target] === 255) {
          distance[target] = depth + 1
          next.push(target)
        }
      }
    }
    frontier = next
  }
  tables = { coMove, sliceMove, distance }
  return tables
}

function walk(t: Tables, cube: Cube): string[] {
  let co = coCoord(cube)
  let slice = sliceCoord(cube)
  const moves: string[] = []
  for (let d = t.distance[co * N_SLICE + slice]; d > 0; d--) {
    const m = MOVES.findIndex(
      (_, i) => t.distance[t.coMove[co * MOVES.length + i] * N_SLICE + t.sliceMove[slice * MOVES.length + i]] === d - 1,
    )
    moves.push(MOVES[m])
    co = t.coMove[co * MOVES.length + m]
    slice = t.sliceMove[slice * MOVES.length + m]
  }
  return moves
}

const distanceOf = (t: Tables, cube: Cube) => t.distance[coCoord(cube) * N_SLICE + sliceCoord(cube)]
const FACE_OF = MOVES.map(m => 'UDRLFB'.indexOf(m[0]))
const ALGORITHMS = MOVES.map(m => new Algorithm(m))

export interface EODRSolution {
  length: number
  normal: string[]
  inverse: string[]
}

/**
 * Optimal DR-UD of `cube`, which must have EO on FB, with NISS: `normal` moves on the state and `inverse`
 * moves on its inverse. Returns null if the cube has no EO on FB.
 */
export function solveEODR(cube: Cube): EODRSolution | null {
  if (cube.getRawEdges().some(e => e & 1)) return null
  const t = getTables()
  const inverse = cube.clone()
  inverse.inverse()
  const linear = walk(t, cube)
  const linearInverse = walk(t, inverse)
  let best: EODRSolution =
    linearInverse.length < linear.length
      ? { length: linearInverse.length, normal: [], inverse: linearInverse }
      : { length: linear.length, normal: linear, inverse: [] }
  // In any solution the shorter side has at most half the moves: enumerate it, finish the other by table.
  for (const [start, side] of [
    [cube, 'normal'],
    [inverse, 'inverse'],
  ] as const) {
    const path: string[] = []
    const search = (state: Cube, depth: number, lastFace: number) => {
      if (depth > 0) {
        const other = state.clone()
        other.inverse()
        const rest = distanceOf(t, other)
        if (depth + rest < best.length) {
          const moves = walk(t, other)
          best =
            side === 'normal'
              ? { length: depth + rest, normal: [...path], inverse: moves }
              : { length: depth + rest, normal: moves, inverse: [...path] }
        }
      }
      if (2 * (depth + 1) > best.length - 1) return
      for (let m = 0; m < MOVES.length; m++) {
        const face = FACE_OF[m]
        if (face === lastFace || (face >> 1 === lastFace >> 1 && face < lastFace)) continue
        const next = state.clone()
        next.twist(ALGORITHMS[m])
        path.push(MOVES[m])
        search(next, depth + 1, face)
        path.pop()
      }
    }
    search(start, 0, -1)
  }
  return best
}
