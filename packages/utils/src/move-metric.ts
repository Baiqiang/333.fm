import { Algorithm, Cube } from 'insertionfinder'

import { removeComment } from './algorithm'
import { CompetitionSubType } from './competition'
import { DNF } from './result'

export enum MoveMetric {
  HTM = 'HTM',
  QTM = 'QTM',
  STM = 'STM',
  ATM = 'ATM',
}

export interface SolutionScore {
  moves: number
  solved: boolean
  centersRestored: boolean | null
}

const FUN_CHALLENGE_LABELS: Partial<Record<CompetitionSubType, string>> = {
  [CompetitionSubType.QTM_CHALLENGE]: 'QTM Challenge',
  [CompetitionSubType.STM_CHALLENGE]: 'STM Challenge',
  [CompetitionSubType.ATM_CHALLENGE]: 'ATM Challenge',
  [CompetitionSubType.CENTER_SOLVED_CHALLENGE]: 'Center Solved Challenge',
}

const FUN_CHALLENGE_SLUGS: Partial<Record<CompetitionSubType, string>> = {
  [CompetitionSubType.QTM_CHALLENGE]: 'qtm',
  [CompetitionSubType.STM_CHALLENGE]: 'stm',
  [CompetitionSubType.ATM_CHALLENGE]: 'atm',
  [CompetitionSubType.CENTER_SOLVED_CHALLENGE]: 'center-solved',
}

export function isFunChallengeSubType(subType: number): subType is CompetitionSubType {
  return subType in FUN_CHALLENGE_LABELS
}

export function isCenterSolvedChallenge(subType: number): boolean {
  return subType === CompetitionSubType.CENTER_SOLVED_CHALLENGE
}

export function funChallengeLabel(subType: CompetitionSubType): string {
  return FUN_CHALLENGE_LABELS[subType] || 'Fun Challenge'
}

export function funChallengeSlug(subType: CompetitionSubType): string {
  return FUN_CHALLENGE_SLUGS[subType] || 'fun'
}

export function funChallengeMetric(subType: CompetitionSubType): MoveMetric {
  switch (subType) {
    case CompetitionSubType.QTM_CHALLENGE:
      return MoveMetric.QTM
    case CompetitionSubType.STM_CHALLENGE:
      return MoveMetric.STM
    case CompetitionSubType.ATM_CHALLENGE:
      return MoveMetric.ATM
    default:
      return MoveMetric.HTM
  }
}

export function centersRestored(sequence: string): boolean {
  const counts = getCenterOrientations(sequence)
  return counts !== null && counts.every(count => count === 0)
}

export function calculateSolutionScore(
  scramble: string,
  solution: string,
  metric = MoveMetric.HTM,
  options: { requireCentersRestored?: boolean } = {},
): SolutionScore {
  const centers = options.requireCentersRestored ? centersRestored(`${scramble} ${solution}`) : null
  try {
    if (solution.includes('NISS') || solution.includes('(')) {
      return { moves: DNF, solved: false, centersRestored: centers }
    }

    const cleanSolution = removeComment(solution)
    const cube = new Cube()
    cube.twist(new Algorithm(scramble))
    cube.twist(new Algorithm(cleanSolution))
    if (!cube.getBestPlacement().isSolved()) {
      return { moves: DNF, solved: false, centersRestored: centers }
    }
    if (options.requireCentersRestored && !centers) {
      return { moves: DNF, solved: true, centersRestored: false }
    }

    const moves = calculateMoveMetric(cleanSolution, metric) * 100
    return {
      moves: moves > 8000 ? DNF : moves,
      solved: true,
      centersRestored: centers,
    }
  } catch {
    return { moves: DNF, solved: false, centersRestored: centers }
  }
}

export function calculateMoveMetric(sequence: string, metric = MoveMetric.HTM): number {
  const cleanSequence = removeComment(sequence)
  switch (metric) {
    case MoveMetric.QTM:
      return new Algorithm(cleanSequence).twists.reduce((sum, twist) => sum + (isHalfTurn(twist) ? 2 : 1), 0)
    case MoveMetric.STM:
      return countSliceTurns(parseTurns(cleanSequence))
    case MoveMetric.ATM:
      return countAxialTurns(parseTurns(cleanSequence))
    case MoveMetric.HTM:
    default:
      return new Algorithm(cleanSequence).length
  }
}

function isHalfTurn(twist: number): boolean {
  return twist % 4 === 2
}

interface ParsedTurns {
  twists: readonly number[]
  // rotationAxes[i]: axes (in the original orientation) of explicit rotations written right before twists[i]
  rotationAxes: number[][]
}

const TOKEN_REGEX = /(?:2?[UDRLFB]w|[UDRLFB])[2']?|[xyz][2']?/g
const ROTATION_FACE: Record<string, string> = { x: 'R', y: 'U', z: 'F' }

// `insertionfinder` folds rotations into the following twists (`R y B` -> `R L y`), so rotation positions are
// tracked separately: a rotation only commutes with turns on its own axis.
function parseTurns(sequence: string): ParsedTurns {
  const { twists } = new Algorithm(sequence)
  const rotationAxes: number[][] = twists.map(() => [])
  const prefix: string[] = []
  let twistIndex = 0
  for (const token of sequence.match(TOKEN_REGEX) ?? []) {
    const rotationFace = ROTATION_FACE[token[0]]
    if (rotationFace) {
      if (twistIndex < twists.length) {
        const probe = new Algorithm([...prefix, rotationFace].join(' ')).twists
        rotationAxes[twistIndex].push(probe[probe.length - 1] >>> 3)
      }
    }
    else {
      twistIndex++
    }
    prefix.push(token)
  }
  return { twists, rotationAxes }
}

function isSeparatedByRotation({ rotationAxes }: ParsedTurns, index: number, axis: number): boolean {
  return rotationAxes[index].some(rotationAxis => rotationAxis !== axis)
}

function countAxialTurns(turns: ParsedTurns): number {
  let count = 0
  let currentAxis: number | null = null
  turns.twists.forEach((twist, index) => {
    const axis = twist >>> 3
    if (axis !== currentAxis || isSeparatedByRotation(turns, index, axis)) {
      count++
      currentAxis = axis
    }
  })
  return count
}

// A slice move is two adjacent opposite-face turns in the same direction: `R L'`, `R' L` or `R2 L2`.
function countSliceTurns(turns: ParsedTurns): number {
  const { twists } = turns
  let count = 0
  for (let i = 0; i < twists.length; i++) {
    const next = twists[i + 1]
    if (next !== undefined && isSliceTurn(twists[i], next) && !isSeparatedByRotation(turns, i + 1, next >>> 3)) {
      i++
    }
    count++
  }
  return count
}

function isSliceTurn(a: number, b: number): boolean {
  return a >>> 3 === b >>> 3 && a >>> 2 !== b >>> 2 && (a % 4) + (b % 4) === 4
}

/**
 * Net clockwise quarter turns (0-3) of each center in face order U, D, R, L, F, B, measured in the original
 * orientation with whole-cube rotations removed.
 */
export function getCenterOrientations(sequence: string): number[] | null {
  try {
    const alg = new Algorithm(removeComment(sequence))
    alg.clearFlags(0)
    const counts = [0, 0, 0, 0, 0, 0]
    for (const twist of alg.twists) {
      const face = twist >> 2
      const qt = twist % 4
      if (qt === 0 || face < 0 || face >= counts.length) continue
      counts[face] = (counts[face] + qt) % 4
    }
    return counts
  } catch {
    return null
  }
}
