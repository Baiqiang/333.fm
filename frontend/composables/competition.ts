import {
  calculateMoveMetric,
  calculateSolutionScore,
  DNF,
  funChallengeMetric,
  getCenterOrientations,
  isCenterSolvedChallenge,
  isFunChallengeSubType,
  MoveMetric,
} from '@333fm/utils'
import { Algorithm, Cube } from 'insertionfinder'

export function useComputedState(props: { scramble: Scramble, competition?: Competition }, form: { solution: string }) {
  const challengeMetric = computed<MoveMetric | null>(() => {
    const subType = props.competition?.subType
    if (typeof subType !== 'number' || !isFunChallengeSubType(subType))
      return null

    return funChallengeMetric(subType)
  })
  const requireCentersRestored = computed<boolean>(() => {
    const subType = props.competition?.subType
    return typeof subType === 'number' && isCenterSolvedChallenge(subType)
  })
  const solutionAlg = computed(() => {
    // check NISS and ()
    if (form.solution.includes('NISS') || form.solution.includes('('))
      return null
    try {
      return new Algorithm(replaceQuote(form.solution))
    }
    catch (e) {
      return null
    }
  })
  const scrambledCube = computed(() => {
    if (props.scramble.cubieCube) {
      const cubieCube = props.scramble.cubieCube
      return Cube.fromCubieCube(cubieCube.corners, cubieCube.edges, cubieCube.placement)
    }

    const cube = new Cube()
    cube.twist(new Algorithm(props.scramble.scramble))
    return cube
  })
  const isSolved = computed<boolean>(() => {
    if (!solutionAlg.value)
      return false

    const cube = scrambledCube.value.clone()
    cube.twist(solutionAlg.value)
    const bestCube = cube.getBestPlacement()
    return bestCube.isSolved()
  })
  // Hidden-scramble challenges only expose cubieCube, so the solved check relies on isSolved
  function countMoves(metric: MoveMetric): number {
    if (!isSolved.value || !solutionAlg.value)
      return DNF
    try {
      const value = props.scramble.scramble
        ? calculateSolutionScore(props.scramble.scramble, form.solution, metric).moves
        : calculateMoveMetric(form.solution, metric) * 100
      if (value === DNF || value > 8000)
        return DNF
      return value / 100
    }
    catch (e) {
      return DNF
    }
  }
  const moves = computed<number>(() => countMoves(challengeMetric.value || MoveMetric.HTM))
  const htmMoves = computed<number>(() => {
    if (!challengeMetric.value)
      return DNF
    return countMoves(MoveMetric.HTM)
  })
  const centersRestored = computed<boolean | null>(() => {
    if (!requireCentersRestored.value)
      return null

    return calculateSolutionScore(props.scramble.scramble, form.solution, MoveMetric.HTM, {
      requireCentersRestored: true,
    }).centersRestored
  })
  const centerOrientations = computed<number[] | null>(() => {
    if (!requireCentersRestored.value || !solutionAlg.value)
      return null
    return getCenterOrientations(`${props.scramble.scramble} ${replaceQuote(form.solution)}`)
  })
  return {
    moves,
    htmMoves,
    isSolved,
    solutionAlg,
    centersRestored,
    centerOrientations,
    challengeMetric,
  }
}
