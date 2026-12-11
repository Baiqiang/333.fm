<script setup lang="ts">
import type { Competition, Scramble } from '~/utils/competition'
import { getCenterOrientations, isCenterSolvedChallenge } from '@333fm/utils'

const props = withDefaults(defineProps<{
  scramble: string
  sticky?: boolean
  printSource?: string
  competition?: Competition
  attempt?: Pick<Scramble, 'number' | 'roundNumber'>
  cubieCube?: {
    corners: number[]
    edges: number[]
    placement: number
  }
  /** Follow the scramble image preference instead of always showing the cube. */
  optionalCube?: boolean
  /** The competition has ended or the user has submitted to this scramble. */
  finished?: boolean
}>(), {
  sticky: true,
  optionalCube: false,
  finished: false,
})
const printable = computed(() => !!props.printSource || !!(props.competition && props.attempt))
const centers = computed(() => {
  const subType = props.competition?.subType
  if (props.cubieCube || typeof subType !== 'number' || !isCenterSolvedChallenge(subType))
    return undefined
  return getCenterOrientations(props.scramble) ?? undefined
})
</script>

<template>
  <StickyScramble :scramble="scramble" :sticky="sticky">
    <template #actions>
      <ScramblePrintLink
        v-if="printable"
        class="max-sm:hidden"
        :scramble="scramble"
        :source="printSource"
        :competition="competition"
        :attempt="attempt"
      />
    </template>
  </StickyScramble>
  <ScramblePrintLink
    v-if="printable"
    class="sm:hidden -mt-1 mb-2"
    :scramble="scramble"
    :source="printSource"
    :competition="competition"
    :attempt="attempt"
  />
  <ScrambleCube v-if="optionalCube" :moves="scramble" :cubie-cube="cubieCube" :finished="finished" :centers="centers" />
  <CubeExpanded v-else :moves="scramble" :cubie-cube="cubieCube" :centers="centers" />
</template>
