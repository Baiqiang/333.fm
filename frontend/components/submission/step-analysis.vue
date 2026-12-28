<script setup lang="ts">
import { IMPROVEMENT_RULES } from '@333fm/utils'

const props = defineProps<{
  analysis: SubmissionAnalysis
}>()
const { t } = useI18n()
const user = useUser()
const showDetails = ref(false)

const ruleExample = (rule: string) => IMPROVEMENT_RULES.find(r => r.id === rule)?.example

const reportDialog = useConfirmDialog()
const reportNote = ref('')
const reporting = ref(false)
const reported = ref(false)
const reportError = ref('')
async function report() {
  reporting.value = true
  reportError.value = ''
  try {
    await useClientApi(`/analysis/${props.analysis.submissionId}/report`, {
      method: 'POST',
      body: { note: reportNote.value },
    })
    reported.value = true
    reportDialog.confirm()
  }
  catch (e: any) {
    reportError.value = e?.data?.message || e.message
  }
  finally {
    reporting.value = false
  }
}

const htrStepMoves = computed(() => {
  const { htrMoves, drMoves } = props.analysis
  return htrMoves !== null && drMoves !== null ? htrMoves - drMoves : null
})
const drFromEo = computed(() => {
  const { drMoves, eoMoves } = props.analysis
  return drMoves !== null && eoMoves !== null ? drMoves - eoMoves : null
})
const afterDR = computed(() => {
  const { finalMoves, drMoves, steps } = props.analysis
  // Without a recognized step after DR, the written DR may not be the one the solution uses.
  if (!steps.some(s => s.kind === 'htr' || s.kind === 'finish'))
    return null
  return finalMoves !== null && drMoves !== null && props.analysis.outcome !== 'dr-merged' ? finalMoves - drMoves : null
})

const afterRzpStat = computed(() => {
  const { drStepMoves, optimalDr } = props.analysis
  return drStepMoves !== null && optimalDr !== null ? t('analysis.afterRzp', { moves: drStepMoves, optimal: optimalDr }) : null
})
const afterDRStat = computed(() => {
  const { optimalDrFinish, optimalDrFinishFree } = props.analysis
  if (afterDR.value === null || optimalDrFinish === null)
    return null
  return optimalDrFinishFree !== null
    ? t('analysis.afterDRFree', { moves: afterDR.value, optimal: optimalDrFinishFree, inDR: optimalDrFinish })
    : t('analysis.afterDR', { moves: afterDR.value, optimal: optimalDrFinish })
})

/** Optimal move count of a step and whether the user matched it. */
function optimalOf(step: AnalysisStep): { optimal: number, matched: boolean } | null {
  const a = props.analysis
  let user: number | null = step.moves
  let optimal: number | null = null
  if (step.kind === 'dr') {
    user = drFromEo.value
    optimal = a.optimalEoDr
  }
  else if (step.kind === 'htr') {
    user = htrStepMoves.value
    optimal = a.optimalHtrNiss !== null && a.optimalHtr !== null ? Math.min(a.optimalHtr, a.optimalHtrNiss) : a.optimalHtr
  }
  else if (step.kind === 'finish' && a.outcome === 'full') {
    // Count the finish from the final solution, where cancellations with earlier steps are applied.
    if (a.finalMoves !== null)
      user = a.finalMoves - (step.total - step.moves + (step.cancelled ?? 0))
    optimal = a.htrMoves !== null ? a.optimalHtrFinish : a.optimalDrFinishFree ?? a.optimalDrFinish
  }
  if (optimal === null || user === null)
    return null
  return { optimal, matched: user <= optimal }
}

const switches = computed(() => {
  const a = props.analysis
  return [
    { stage: 'eo', drm: a.eoSwitchDrm, arm: a.eoSwitchArm },
    { stage: 'rzp', drm: a.rzpSwitchDrm, arm: a.rzpSwitchArm },
  ].filter((s): s is { stage: string, drm: string, arm: string } => !!s.drm && !!s.arm)
})
const steps = computed(() => props.analysis.steps.map((step) => {
  const slices = leftSlices(step.detail)
  return { ...step, optimal: optimalOf(step), slices, offDR: !!slices && slicesOffDR(slices, props.analysis.drAxis), inserted: analysisInserts(step, props.analysis.drAxis) }
}))
const chips = computed(() => props.analysis.outcome === 'block-building' ? steps.value.filter(s => s.kind === 'eo') : steps.value)
const solutions = computed(() => {
  const s = props.analysis.optimalSolutions ?? {}
  const a = props.analysis
  const drOptimal = a.optimalEoDr !== null && drFromEo.value !== null && drFromEo.value > a.optimalEoDr
  return [
    { key: 'dr', label: t('analysis.solutions.dr'), moves: drOptimal ? s.dr : undefined, length: a.optimalEoDr },
    { key: 'htr', label: t('analysis.solutions.htr'), moves: s.htr, length: a.optimalHtr },
    { key: 'htrNiss', label: t('analysis.solutions.htrNiss'), moves: a.optimalHtrNiss !== a.optimalHtr ? s.htrNiss : undefined, length: a.optimalHtrNiss },
    { key: 'htrFinish', label: t('analysis.solutions.htrFinish'), moves: s.htrFinish, length: a.optimalHtrFinish, all: s.htrFinishAll, classes: s.htrFinishClasses },
    { key: 'drFinish', label: t('analysis.solutions.drFinish'), moves: s.drFinish, length: a.optimalDrFinish, all: s.drFinishAll, classes: s.drFinishClasses },
    { key: 'drFinishFree', label: t('analysis.solutions.drFinishFree'), moves: s.drFinishFree, length: a.optimalDrFinishFree },
  ]
    .filter(x => x.moves)
    .map(x => ({ ...x, all: x.all?.length ? x.all : [x.moves!], classes: x.classes ?? 1 }))
})
const INLINE_SOLUTIONS = 3
const solutionsDialog = ref<(typeof solutions.value)[number] | null>(null)
</script>

<template>
  <div class="text-xs my-1">
    <div class="flex flex-wrap items-center gap-1">
      <NuxtLink
        v-if="analysis.outcome === 'block-building'"
        :to="analysisSearchLink('type', analysis.outcome)"
        class="px-1.5 py-0.5 font-medium bg-teal-100 text-teal-700 dark:bg-teal-900 dark:text-teal-200"
      >
        {{ $t('analysis.outcomes.block-building') }}
      </NuxtLink>
      <template v-for="(step, i) in chips" :key="i">
        <span
          class="px-1.5 py-0.5 font-medium"
          :class="step.offDR ? OFF_DR_SLICE_CLASS : ANALYSIS_STEP_CLASSES[step.kind]"
          :title="step.label"
        >
          {{ step.kind === 'finish' && step.detail ? step.detail : [$t(`analysis.steps.${step.kind}`), step.detail].filter(Boolean).join(' ') }}
          {{ step.moves }}<span class="opacity-60">{{ step.cancelled ? `-${step.cancelled}` : '' }}/{{ step.total }}</span>
          <template v-if="step.optimal">
            <Icon v-if="step.optimal.matched" name="heroicons:check-16-solid" class="text-green-600 align-[-2px]" size="12" />
            <span v-else class="text-orange-600 dark:text-orange-400">({{ $t('analysis.optimal', { n: step.optimal.optimal }) }})</span>
          </template>
        </span>
        <span
          v-for="insert in step.inserted"
          :key="insert.name"
          class="px-1.5 py-0.5 font-medium"
          :class="insert.class"
          :title="$t(`analysis.insert.${insert.method}`, { slice: insert.name })"
        >
          {{ insert.name }} {{ insert.count }}<span class="opacity-60">/{{ insert.total }}</span>
          <template v-if="insert.method === 'blockyfish'"> blockyfish</template>
        </span>
      </template>
      <NuxtLink
        v-if="analysis.trigger && analysis.triggerKey"
        :to="analysisSearchLink('trigger', analysis.triggerKey)"
        class="px-1.5 py-px border border-indigo-300 text-indigo-600 dark:text-indigo-300 font-mono hover:bg-indigo-50 dark:hover:bg-indigo-950"
        :title="$t('analysis.searchTrigger')"
      >
        {{ formatAnalysisMoves(analysis.trigger.side === 'normal' ? analysis.trigger.moves : '', analysis.trigger.side === 'inverse' ? analysis.trigger.moves : '') }}
      </NuxtLink>
      <span
        v-if="analysis.rzp"
        class="inline-flex items-center text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 divide-x divide-gray-200 dark:divide-gray-700"
      >
        <NuxtLink
          :to="analysisSearchLink('drm', analysis.rzp)"
          class="px-1.5 py-px hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-indigo-600"
          :title="$t('analysis.drm')"
        >
          {{ analysis.rzp }}
        </NuxtLink>
        <NuxtLink
          v-if="analysis.arm"
          :to="analysisSearchLink('drm', analysis.rzp, { arm: armQuery(analysis.arm) })"
          class="px-1.5 py-px hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-indigo-600"
          :title="$t('analysis.arm')"
        >
          {{ formatArm(analysis.arm) }}
        </NuxtLink>
      </span>
      <span
        v-if="analysis.rzpSwitchDrm"
        class="inline-flex items-center text-orange-600 dark:text-orange-400 border border-orange-400 dark:border-orange-600 divide-x divide-orange-300 dark:divide-orange-700"
      >
        <NuxtLink
          :to="analysisSearchLink('switch', 'rzp', { sdrm: analysis.rzpSwitchDrm })"
          class="px-1.5 py-px hover:bg-orange-50 dark:hover:bg-orange-950"
          :title="`${$t('analysis.switch.rzp')} · ${$t('analysis.drm')}`"
        >
          {{ analysis.rzpSwitchDrm }}
        </NuxtLink>
        <NuxtLink
          v-if="analysis.rzpSwitchArm"
          :to="analysisSearchLink('switch', 'rzp', { sdrm: analysis.rzpSwitchDrm, sarm: armQuery(analysis.rzpSwitchArm) })"
          class="px-1.5 py-px hover:bg-orange-50 dark:hover:bg-orange-950"
          :title="`${$t('analysis.switch.rzp')} · ${$t('analysis.arm')}`"
        >
          {{ formatArm(analysis.rzpSwitchArm) }}
        </NuxtLink>
      </span>
      <span
        v-if="analysis.htrSubset"
        class="inline-flex items-center text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700"
      >
        <NuxtLink
          v-if="analysis.htrSubset"
          :to="{ path: '/tools/htr-subset-stats', query: { subset: analysis.htrSubset } }"
          class="px-1.5 py-px hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-indigo-600"
          :title="$t('analysis.subset')"
        >
          {{ formatDRSubset(analysis.htrSubset, analysis.drCorners, analysis.drEdges) }}
        </NuxtLink>
      </span>
      <button
        v-if="analysis.improvement"
        type="button"
        class="px-1.5 py-0.5 font-medium bg-lime-100 text-lime-800 dark:bg-lime-900/50 dark:text-lime-200"
        :title="$t('analysis.improvement.title')"
        @click="showDetails = !showDetails"
      >
        <Icon name="heroicons:light-bulb-16-solid" class="align-[-2px]" size="12" />
        {{ $t('analysis.improvement.chip', { from: analysis.improvement.originalMoves, to: analysis.improvement.moves }) }}
      </button>
      <button type="button" class="text-indigo-500 px-1" @click="showDetails = !showDetails">
        {{ $t('analysis.details') }}
        <Icon :name="showDetails ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'" size="12" />
      </button>
    </div>
    <TransitionHeight>
      <div v-if="showDetails" class="mt-1.5 border-l-2 border-indigo-200 dark:border-indigo-800 pl-3 divide-y divide-dashed divide-gray-200 [&>*]:py-2 [&>*:first-child]:pt-0.5 [&>*:last-child]:pb-0.5">
        <section class="space-y-1">
          <div v-for="(step, i) in steps" :key="i" class="font-mono">
            {{ formatAnalysisMoves(step.normal, step.inverse) }}
            <span class="text-gray-400">//{{ step.unsolved ? step.detail ?? '' : `${step.kind === 'dr' && analysis.outcome === 'dr-merged' ? analysisStepComment('htr', null) : analysisStepComment(step.kind, step.kind === 'eo' ? analysis.eoAxis : analysis.drAxis)}${step.detail ? ` ${step.detail}` : ''}` }} ({{ step.moves }}{{ step.cancelled ? `-${step.cancelled}` : '' }}/{{ step.total }})</span>
            <div v-for="insert in step.inserted" :key="insert.name" class="mt-0.5">
              <span class="px-1 font-sans" :class="insert.class">{{ $t(`analysis.insert.${insert.method}`, { slice: insert.name }) }}</span>
              <span class="text-gray-400"> ({{ insert.count }}/{{ insert.total }})</span>
            </div>
          </div>
          <div v-for="(r, i) in analysis.replacements ?? []" :key="`r${i}`" class="font-mono text-gray-600 dark:text-gray-400">
            <span class="font-sans">{{ $t('analysis.replacement') }}</span> [{{ r.from }}] → {{ r.to }}
          </div>
          <div v-if="switches.length" class="flex flex-wrap gap-x-3">
            <NuxtLink
              v-for="sw in switches"
              :key="sw.stage"
              :to="analysisSearchLink('switch', sw.stage, { sdrm: sw.drm, sarm: armQuery(sw.arm) })"
              class="text-amber-700 dark:text-amber-300 hover:underline"
              :title="$t('analysis.switchTitle')"
            >
              {{ $t(`analysis.switch.${sw.stage}`) }} · {{ sw.drm }} {{ formatArm(sw.arm) }}
            </NuxtLink>
          </div>
        </section>
        <section v-if="analysis.improvement">
          <div class="mb-1.5 font-medium text-lime-700 dark:text-lime-300">
            <Icon name="heroicons:light-bulb-16-solid" class="align-[-2px]" size="12" />
            {{ $t('analysis.improvement.title') }}
          </div>
          <ol class="space-y-2 sm:grid sm:grid-cols-[max-content_1fr] sm:gap-x-3 sm:space-y-0 sm:gap-y-1">
            <li v-for="(s, i) in analysis.improvement.steps" :key="i" class="sm:contents">
              <span class="block text-gray-500">
                <span class="text-gray-400 tabular-nums">{{ i + 1 }}.</span>
                {{ (s.methods ?? [s.method]).map(m => $t(`analysis.improvement.${m}`, { slices: s.slices?.join('+') })).join(' + ') }}
              </span>
              <span class="block font-mono mt-0.5 ml-1 pl-2 border-l border-gray-200 sm:mt-0 sm:ml-0 sm:pl-0 sm:border-l-0">
                <span class="block sm:inline text-gray-400">[{{ s.from }}]</span>
                <span class="flex sm:inline">
                  <span class="shrink-0 text-indigo-400 pr-1 sm:px-1">→</span>
                  <span class="min-w-0">
                    <span class="text-gray-800 dark:text-gray-200">{{ s.to || '∅' }}</span>
                    <span class="text-gray-400"> ({{ s.moves }})</span>
                  </span>
                </span>
                <span v-for="rule in s.rules ?? []" :key="rule" class="block text-xs text-gray-400">
                  <NuxtLink
                    :to="analysisSearchLink('rule', rule)"
                    class="font-sans text-indigo-500 hover:underline"
                    :title="$t('analysis.improvement.ruleSearch')"
                  >{{ $t('analysis.improvement.rule', { rule }) }}</NuxtLink>
                  {{ ruleExample(rule) }}
                </span>
              </span>
            </li>
          </ol>
          <div class="mt-2 px-2 py-1 font-mono bg-lime-50 dark:bg-lime-900/20 border-l-2 border-lime-500 text-gray-900 dark:text-gray-100">
            {{ analysis.improvement.solution }} <span class="text-gray-500">({{ analysis.improvement.moves }})</span>
          </div>
        </section>
        <section v-if="solutions.length || afterRzpStat || afterDRStat">
          <div v-if="solutions.length" class="mb-1.5 font-medium text-gray-600 dark:text-gray-300">
            {{ $t('analysis.optimalSolutions') }}
          </div>
          <div v-if="afterRzpStat || afterDRStat" class="mb-1.5 text-gray-600 dark:text-gray-400">
            <div v-if="afterRzpStat">
              {{ afterRzpStat }}
            </div>
            <div v-if="afterDRStat">
              {{ afterDRStat }}
            </div>
          </div>
          <dl v-if="solutions.length" class="space-y-2 sm:grid sm:grid-cols-[max-content_1fr] sm:gap-x-3 sm:space-y-0 sm:gap-y-1.5">
            <div v-for="s in solutions" :key="s.key" class="sm:contents">
              <dt class="text-gray-500 whitespace-nowrap">
                {{ s.label }} <span class="text-gray-400">({{ s.length }})</span>
              </dt>
              <dd class="min-w-0 mt-0.5 ml-1 pl-2 border-l border-gray-200 sm:mt-0 sm:ml-0 sm:pl-0 sm:border-l-0">
                <div v-for="moves in s.all.slice(0, INLINE_SOLUTIONS)" :key="moves" class="font-mono">
                  {{ moves }}
                </div>
                <button
                  v-if="s.classes > INLINE_SOLUTIONS"
                  type="button"
                  class="text-indigo-500 hover:text-indigo-600 dark:text-indigo-400 dark:hover:text-indigo-300"
                  @click="solutionsDialog = s"
                >
                  {{ $t('analysis.allSolutions', { n: s.classes }) }}
                </button>
              </dd>
            </div>
          </dl>
        </section>
        <section class="space-y-1">
          <div v-if="analysis.repaired" class="text-yellow-600">
            {{ $t('analysis.repaired') }}
          </div>
          <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div class="text-gray-400">
              {{ $t(`analysis.outcomes.${analysis.outcome}`) }}
              <template v-if="analysis.eoAxis">
                · EO {{ analysis.eoAxis }}
              </template>
              <template v-if="analysis.drAxis">
                · DR {{ analysis.drAxis }}
              </template>
              <template v-if="analysis.drQt !== null">
                · {{ analysis.drQt }}QT
              </template>
            </div>
            <template v-if="analysis.submissionId">
              <span v-if="reported" class="text-green-600 dark:text-green-400">
                {{ $t('analysis.report.done') }}
              </span>
              <button v-else type="button" class="text-orange-500 hover:text-orange-600 dark:text-orange-400 dark:hover:text-orange-300 inline-flex items-center gap-0.5" @click="reportDialog.reveal()">
                <Icon name="heroicons:flag" size="12" />
                {{ $t('analysis.report.button') }}
              </button>
            </template>
          </div>
        </section>
      </div>
    </TransitionHeight>
    <Teleport to="body">
      <Modal v-if="reportDialog.isRevealed.value && !user.signedIn" :cancel="reportDialog.cancel">
        <div class="mb-4">
          {{ $t('analysis.report.signIn') }}
        </div>
        <div class="flex gap-2 justify-end">
          <button class="bg-gray-200 hover:bg-gray-300 cursor-pointer px-2 py-1" @click="reportDialog.cancel()">
            {{ $t('form.cancel') }}
          </button>
          <NuxtLink to="/sign-in" class="bg-indigo-500 hover:bg-indigo-500/90 text-white px-2 py-1">
            {{ $t('header.signIn') }}
          </NuxtLink>
        </div>
      </Modal>
      <Modal v-else-if="reportDialog.isRevealed.value" :cancel="reportDialog.cancel">
        <div class="mb-3">
          {{ $t('analysis.report.confirm') }}
        </div>
        <textarea
          v-model="reportNote"
          maxlength="500"
          rows="3"
          class="block w-full shadow-sm border-gray-300 text-sm focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
          :placeholder="$t('analysis.report.note')"
        />
        <div v-if="reportError" class="text-red-500 text-sm mt-2">
          {{ reportError }}
        </div>
        <div class="flex gap-2 justify-end mt-4">
          <button class="bg-gray-200 hover:bg-gray-300 cursor-pointer px-2 py-1" @click="reportDialog.cancel()">
            {{ $t('form.cancel') }}
          </button>
          <button
            class="bg-orange-500 hover:bg-orange-500/90 text-white cursor-pointer px-2 py-1 disabled:opacity-50"
            :disabled="reporting"
            @click="report"
          >
            {{ $t('analysis.report.submit') }}
          </button>
        </div>
      </Modal>
      <Modal v-if="solutionsDialog" :cancel="() => solutionsDialog = null">
        <div class="mb-1 font-bold">
          {{ solutionsDialog.label }} ({{ solutionsDialog.length }})
        </div>
        <div class="text-gray-500 text-sm mb-3">
          {{ $t('analysis.sliceDistinct') }}
          <template v-if="solutionsDialog.classes > solutionsDialog.all.length">
            · {{ $t('analysis.showingSolutions', { shown: solutionsDialog.all.length, n: solutionsDialog.classes }) }}
          </template>
        </div>
        <ol class="max-h-[60vh] overflow-y-auto font-mono text-sm list-decimal pl-8">
          <li v-for="moves in solutionsDialog.all" :key="moves">
            {{ moves }}
          </li>
        </ol>
        <div class="flex justify-end mt-4">
          <button class="bg-gray-200 hover:bg-gray-300 cursor-pointer px-2 py-1" @click="solutionsDialog = null">
            {{ $t('analysis.close') }}
          </button>
        </div>
      </Modal>
    </Teleport>
  </div>
</template>
