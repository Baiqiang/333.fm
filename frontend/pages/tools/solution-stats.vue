<script setup lang="ts">
interface StatsRow {
  value: string
  count: number
  [key: string]: string | number | null
}

interface SolutionStats {
  summary: Record<string, number | null>
  outcome: StatsRow[]
  subset: StatsRow[]
  trigger: StatsRow[]
  rzp: StatsRow[]
  distribution: Record<'eo' | 'dr' | 'htr' | 'moves' | 'qt', { value: number, count: number }[]>
}

const { t } = useI18n()
const NuxtLink = resolveComponent('NuxtLink')
useSeoMeta({ title: t('tools.solutionStats.title') })

const { data: stats, pending } = await useApi<SolutionStats>('/analysis/stats')

const avg = (v: number | string | null | undefined) => (v === null || v === undefined ? '-' : Number(v).toFixed(2))
function pct(part: number | null | undefined, whole: number | null | undefined) {
  return whole ? `${((Number(part ?? 0) / Number(whole)) * 100).toFixed(1)}%` : '-'
}

const summaryCards = computed(() => {
  const s = stats.value?.summary
  if (!s)
    return []
  return [
    { label: t('tools.solutionStats.total'), value: String(s.total ?? 0) },
    { label: t('tools.solutionStats.avgEO'), value: avg(s.eo) },
    { label: t('tools.solutionStats.avgDR'), value: avg(s.dr) },
    { label: t('tools.solutionStats.avgHTR'), value: avg(s.htr) },
    { label: t('tools.solutionStats.avgFinal'), value: avg(s.final) },
    { label: t('tools.solutionStats.drOptimal'), value: pct(s.drOptimal, s.drKnown) },
    { label: t('tools.solutionStats.htrOptimal'), value: pct(s.htrOptimal, s.htrKnown) },
    { label: t('tools.solutionStats.finishOptimal'), value: pct(s.finishOptimal, s.finishKnown) },
    { label: t('tools.solutionStats.afterDrGap'), value: avg(s.afterDrGap) },
    { label: t('tools.solutionStats.switchEo'), value: String(s.switchEo ?? 0), to: analysisSearchLink('switch', 'eo') },
    { label: t('tools.solutionStats.switchRzp'), value: String(s.switchRzp ?? 0), to: analysisSearchLink('switch', 'rzp') },
  ]
})
const distributions = computed(() => {
  const d = stats.value?.distribution
  if (!d)
    return []
  const searchBy = (key: string) => (filter: string) => analysisSearchLink(key, filter)
  return [
    { key: 'eo', title: t('tools.solutionStats.eoDistribution'), rows: d.eo, tailFrom: 7, link: searchBy('eo') },
    { key: 'dr', title: t('tools.solutionStats.drDistribution'), rows: d.dr, tailFrom: 16, link: searchBy('dr') },
    { key: 'htr', title: t('tools.solutionStats.htrDistribution'), rows: d.htr, tailFrom: 25, link: searchBy('htr') },
    { key: 'moves', title: t('tools.solutionStats.movesDistribution'), rows: d.moves, tailFrom: 40 },
    { key: 'qt', title: t('tools.solutionStats.qtDistribution'), rows: d.qt, link: searchBy('qt') },
  ]
})
const maxOutcome = computed(() => Math.max(1, ...(stats.value?.outcome ?? []).map(r => r.count)))
</script>

<template>
  <div class="pb-20">
    <Heading1>
      {{ $t('tools.solutionStats.title') }}
    </Heading1>
    <p class="text-sm text-gray-600 mb-4">
      {{ $t('tools.solutionStats.description') }}
    </p>
    <Loading v-if="pending" />
    <template v-else-if="stats">
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 mb-6">
        <component
          :is="card.to ? NuxtLink : 'div'"
          v-for="card in summaryCards"
          :key="card.label"
          :to="card.to"
          class="bg-white dark:bg-gray-900 shadow-md p-3"
          :class="{ 'hover:bg-indigo-50 dark:hover:bg-indigo-950': card.to }"
        >
          <div class="text-xs text-gray-500">
            {{ card.label }}
          </div>
          <div class="text-xl font-semibold font-mono">
            {{ card.value }}
          </div>
        </component>
      </div>

      <section class="mb-6">
        <h2 class="text-lg font-bold font-poppins mb-2">
          {{ $t('tools.solutionStats.distributions') }}
        </h2>
        <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Histogram v-for="d in distributions" :key="d.key" :title="d.title" :rows="d.rows" :tail-from="d.tailFrom" :link="d.link" />
        </div>
      </section>

      <section class="mb-6">
        <h2 class="text-lg font-bold font-poppins mb-2">
          {{ $t('tools.solutionStats.outcomes') }}
        </h2>
        <div class="space-y-1 text-sm">
          <NuxtLink
            v-for="row in stats.outcome"
            :key="row.value"
            :to="analysisSearchLink('type', row.value)"
            class="flex items-center gap-2 hover:bg-indigo-50 dark:hover:bg-indigo-950"
          >
            <span class="w-40 shrink-0">{{ $t(`analysis.outcomes.${row.value}`) }}</span>
            <span class="h-3 bg-indigo-400" :style="{ width: `${(row.count / maxOutcome) * 60}%` }" />
            <span class="text-gray-500 font-mono">{{ row.count }}</span>
          </NuxtLink>
        </div>
      </section>

      <section class="mb-6 overflow-x-auto">
        <h2 class="text-lg font-bold font-poppins mb-2">
          {{ $t('tools.solutionStats.bySubset') }}
        </h2>
        <table class="w-full text-sm">
          <thead class="text-left text-gray-500 border-b border-gray-300 dark:border-gray-700">
            <tr>
              <th class="py-1">
                {{ $t('analysis.subset') }}
              </th>
              <th>{{ $t('tools.solutionStats.count') }}</th>
              <th>{{ $t('tools.solutionStats.htrStep') }}</th>
              <th>{{ $t('tools.solutionStats.afterDr') }}</th>
            </tr>
          </thead>
          <tbody class="font-mono">
            <tr v-for="row in stats.subset" :key="row.value" class="border-b border-gray-100 dark:border-gray-800">
              <td class="py-1">
                <NuxtLink :to="analysisSearchLink('subset', row.value)" class="text-indigo-500 hover:underline">
                  {{ formatHtrSubset(row.value) }}
                </NuxtLink>
              </td>
              <td>{{ row.count }}</td>
              <td>{{ avg(row.htr) }} <span class="text-gray-400">({{ avg(row.htrOptimal) }})</span></td>
              <td>{{ avg(row.afterDr) }} <span class="text-gray-400">({{ avg(row.afterDrOptimal) }})</span></td>
            </tr>
          </tbody>
        </table>
      </section>

      <div class="grid md:grid-cols-2 gap-6">
        <section class="overflow-x-auto">
          <h2 class="text-lg font-bold font-poppins mb-2">
            {{ $t('tools.solutionStats.byTrigger') }}
          </h2>
          <table class="w-full text-sm">
            <thead class="text-left text-gray-500 border-b border-gray-300 dark:border-gray-700">
              <tr>
                <th class="py-1">
                  {{ $t('analysis.trigger') }}
                </th>
                <th>{{ $t('tools.solutionStats.count') }}</th>
                <th>{{ $t('tools.solutionStats.drStep') }}</th>
                <th>{{ $t('tools.solutionStats.final') }}</th>
              </tr>
            </thead>
            <tbody class="font-mono">
              <tr v-for="row in stats.trigger" :key="row.value" class="border-b border-gray-100 dark:border-gray-800">
                <td class="py-1">
                  <NuxtLink :to="analysisSearchLink('trigger', row.value)" class="text-indigo-500 hover:underline">
                    {{ row.value }}
                  </NuxtLink>
                </td>
                <td>{{ row.count }}</td>
                <td>{{ avg(row.drStep) }} <span class="text-gray-400">({{ avg(row.drOptimal) }})</span></td>
                <td>{{ avg(row.final) }}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section class="overflow-x-auto">
          <h2 class="text-lg font-bold font-poppins mb-2">
            {{ $t('tools.solutionStats.byRzp') }}
          </h2>
          <table class="w-full text-sm">
            <thead class="text-left text-gray-500 border-b border-gray-300 dark:border-gray-700">
              <tr>
                <th class="py-1">
                  DRM
                </th>
                <th>ARM</th>
                <th>{{ $t('tools.solutionStats.count') }}</th>
                <th>{{ $t('tools.solutionStats.drStep') }}</th>
              </tr>
            </thead>
            <tbody class="font-mono">
              <tr v-for="row in stats.rzp" :key="`${row.value}-${row.arm}`" class="border-b border-gray-100 dark:border-gray-800">
                <td class="py-1">
                  <NuxtLink :to="analysisSearchLink('drm', row.value)" class="text-indigo-500 hover:underline">
                    {{ row.value }}
                  </NuxtLink>
                </td>
                <td>
                  <NuxtLink v-if="row.arm" :to="analysisSearchLink('drm', row.value, { arm: armQuery(String(row.arm)) })" class="text-indigo-500 hover:underline">
                    {{ formatArm(String(row.arm)) }}
                  </NuxtLink>
                </td>
                <td>{{ row.count }}</td>
                <td>{{ avg(row.drStep) }} <span class="text-gray-400">({{ avg(row.drOptimal) }})</span></td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </template>
  </div>
</template>
