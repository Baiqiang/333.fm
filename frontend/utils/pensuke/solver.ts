import type { Cube } from 'insertionfinder'
import type { LsSolution, PensukeStep } from './types'
import type { AxisKey } from '~/utils/fr/types'

import { solveSliceHalfTurns } from '@333fm/utils'
import { applyMoves, type CubeState } from '~/utils/fr/cube'
import { classifyBrFacePair, formatBrLabel } from './classification'
import { brPairsForFrAxis } from './types'

function decomposeSolution(
  start: CubeState,
  moves: string[],
  frAxis: AxisKey,
): PensukeStep[] {
  const [br0, br1] = brPairsForFrAxis(frAxis)
  const tracks = (state: CubeState): [string, string] => [
    formatBrLabel(classifyBrFacePair(state, frAxis, br0)),
    formatBrLabel(classifyBrFacePair(state, frAxis, br1)),
  ]
  const steps: PensukeStep[] = [{ move: null, brTracks: tracks(start) }]
  let cur = start
  for (const m of moves) {
    cur = applyMoves(cur, [m])
    steps.push({ move: m, brTracks: tracks(cur) })
  }
  return steps
}

/** Optimal HT-only Leave Slice solution via the precomputed distance table. */
export function solveLeaveSlice(
  start: CubeState,
  cube: Cube,
  lsAxis: AxisKey,
  frAxis: AxisKey,
): LsSolution[] {
  let moves: string[]
  try {
    moves = solveSliceHalfTurns(cube, { mode: 'ls', axis: lsAxis })
  }
  catch {
    // Not a true HTR (e.g. fake HTR): unreachable with half turns only.
    return []
  }
  const steps = decomposeSolution(start, moves, frAxis)
  return [{
    moves,
    direction: 'normal',
    lsAxis,
    brTrack0: steps.map(s => s.brTracks[0]),
    brTrack1: steps.map(s => s.brTracks[1]),
    steps,
  }]
}
