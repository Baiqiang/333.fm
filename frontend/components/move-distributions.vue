<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

const props = defineProps<{
  distribution: MoveDistribution
  /** Search link for a `key:filter` move filter; the solution length has none. */
  link?: (key: string, filter: string) => RouteLocationRaw
  card?: boolean
}>()

const { t } = useI18n()

const charts = computed(() => {
  const d = props.distribution
  const searchBy = (key: string) => props.link && ((filter: string) => props.link!(key, filter))
  return [
    { key: 'eo', title: t('tools.solutionStats.eoDistribution'), rows: d.eo, tailFrom: 7, link: searchBy('eo') },
    { key: 'dr', title: t('tools.solutionStats.drDistribution'), rows: d.dr, tailFrom: 16, link: searchBy('dr') },
    { key: 'htr', title: t('tools.solutionStats.htrDistribution'), rows: d.htr, tailFrom: 25, link: searchBy('htr') },
    { key: 'moves', title: t('tools.solutionStats.movesDistribution'), rows: d.moves, tailFrom: 40, link: undefined },
    { key: 'qt', title: t('tools.solutionStats.qtDistribution'), rows: d.qt, tailFrom: undefined, link: searchBy('qt') },
  ]
})
</script>

<template>
  <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
    <Histogram
      v-for="c in charts"
      :key="c.key"
      :title="c.title"
      :rows="c.rows"
      :tail-from="c.tailFrom"
      :link="c.link"
      :class="card && 'bg-white dark:bg-gray-900 shadow-md p-3'"
    />
  </div>
</template>
