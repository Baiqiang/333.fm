<script setup lang="ts">
import { analyzeSkeleton } from '@333fm/utils'

const props = defineProps<{
  scramble: string
  comment: string
  solution: string
}>()

const comment = refDebounced(toRef(props, 'comment'), 400)
const solution = refDebounced(toRef(props, 'solution'), 400)

const analysis = computed<SubmissionAnalysis | null>(() => {
  if (!comment.value.trim())
    return null
  let a: ReturnType<typeof analyzeSkeleton>
  try {
    a = analyzeSkeleton(props.scramble, comment.value, solution.value || undefined)
  }
  catch {
    return null
  }
  if (!a || !a.steps.length || a.outcome === 'no-moves' || a.outcome === 'no-stage')
    return null
  const eoSwitch = a.switches.find(s => s.stage === 'eo')
  const rzpSwitch = a.switches.find(s => s.stage === 'rzp')
  return {
    submissionId: 0,
    outcome: a.outcome,
    inverted: a.inverted,
    repaired: a.repaired,
    niss: a.niss,
    eoAxis: a.eoAxis,
    drAxis: a.drAxis,
    eoMoves: a.eoMoves,
    drMoves: a.drMoves,
    htrMoves: a.htrMoves,
    finalMoves: null,
    drCorners: a.drCorners,
    drEdges: a.drEdges,
    drQt: a.drQt,
    htrSubset: a.htrSubset,
    htrGroup: a.htrGroup,
    rzp: a.drm?.drm ?? null,
    arm: a.drm?.arm ?? null,
    drEoAxis: a.drm?.eoAxis ?? null,
    switchStage: a.switches.length > 1 ? 'both' : a.switches[0]?.stage ?? null,
    eoSwitchDrm: eoSwitch?.drm ?? null,
    eoSwitchArm: eoSwitch?.arm ?? null,
    rzpSwitchDrm: rzpSwitch?.drm ?? null,
    rzpSwitchArm: rzpSwitch?.arm ?? null,
    drCaseId: null,
    triggerKey: a.trigger?.key ?? null,
    trigger: a.trigger ? { moves: a.trigger.moves, setup: a.trigger.setup, rzp: a.trigger.rzp, side: a.trigger.side } : null,
    triggerLength: a.trigger?.length ?? null,
    drStepMoves: null,
    optimalDr: null,
    optimalHtr: null,
    optimalHtrNiss: null,
    optimalHtrFinish: null,
    optimalDrFinish: null,
    optimalDrFinishFree: null,
    optimalEoDr: null,
    optimalSolutions: null,
    replacements: a.replacements.length ? a.replacements : null,
    improvement: null,
    steps: a.steps.map(s => ({
      kind: s.kind,
      normal: s.normal.join(' '),
      inverse: s.inverse.join(' '),
      moves: s.moves,
      total: s.total,
      label: s.label,
    })),
  }
})
const hasStepLabels = computed(() => /\b(?:eo|dr|htr)\b/i.test(comment.value))
</script>

<template>
  <div v-if="analysis || hasStepLabels" class="mt-1">
    <div class="text-xs text-gray-500">
      {{ $t('analysis.preview') }}
    </div>
    <SubmissionStepAnalysis v-if="analysis" :analysis="analysis" />
    <div v-else class="text-xs text-gray-400">
      {{ $t('analysis.previewEmpty') }}
    </div>
  </div>
</template>
