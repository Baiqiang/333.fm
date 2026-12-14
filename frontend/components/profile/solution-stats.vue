<script setup lang="ts">
import type { NullableFacet, SearchFacet } from '@333fm/utils'
import { FACET_FILTER_KEYS } from '@333fm/utils'

const props = defineProps<{
  user: User
  startDate?: string
  endDate?: string
}>()

const { t } = useI18n()
const { timezone } = useDateTime()
/** Facets showing all their values instead of the top ones. */
const expanded = ref<SearchFacet[]>([])
const params = computed(() => {
  const p: Record<string, string | number> = { userId: props.user.id, distribution: 1 }
  if (props.startDate)
    p.startDate = props.startDate
  if (props.endDate)
    p.endDate = props.endDate
  if (props.startDate || props.endDate)
    p.tz = timezone.value
  if (expanded.value.length)
    p.expand = expanded.value.join(',')
  return p
})
const { data } = await useApi<AnalysisFacets>('/search/submissions/facets', {
  params,
  lazy: true,
  // Date ranges are in the browser timezone, unknown during SSR.
  server: !props.startDate && !props.endDate,
})

const solver = computed(() => props.user.wcaId || props.user.name)
const dateFilters = computed(() => {
  const q: Record<string, string> = {}
  if (props.startDate)
    q.startDate = props.startDate
  if (props.endDate)
    q.endDate = props.endDate
  return q
})
function searchLink(more: Record<string, string> = {}) {
  const link = analysisSearchLink('user', solver.value, more)
  return { ...link, query: { ...link.query, ...dateFilters.value } }
}

const averages = computed(() => {
  const a = data.value?.average
  if (!a)
    return []
  return ([
    ['moves', t('search.filters.moves')],
    ['eo', 'EO'],
    ['dr', 'DR'],
    ['htr', 'HTR'],
  ] as const)
    .filter(([key]) => a[key] !== null)
    .map(([key, label]) => ({ key, label, value: a[key]!.toFixed(2) }))
})

interface StatItem {
  key: string
  kind: 'value' | 'more' | 'less'
  facet: SearchFacet
  label: string
  count?: number
  to?: ReturnType<typeof searchLink>
}

const groups = computed(() => {
  const f = data.value
  if (!f?.total)
    return []
  const values = (name: SearchFacet, items: AnalysisFacet[], format: (v: string) => string): StatItem[] =>
    items.map(i => ({
      key: `${name}:${i.value}`,
      kind: 'value',
      facet: name,
      label: format(i.value),
      count: i.count,
      to: searchLink({ [FACET_FILTER_KEYS[name][0]]: name === 'arm' ? armQuery(i.value) : i.value }),
    }))
  const list = (name: NullableFacet | 'outcome', l: AnalysisFacetList, format: (v: string) => string): StatItem[] => {
    const items = values(name, l.items, format)
    if (l.other)
      items.push({ key: `${name}:more`, kind: 'more', facet: name, label: t('search.facetOther'), count: l.other })
    else if (expanded.value.includes(name))
      items.push({ key: `${name}:less`, kind: 'less', facet: name, label: t('search.facetLess') })
    return items
  }
  return [
    { key: 'outcome', label: t('search.facets.outcome'), items: list('outcome', f.outcome, v => t(`analysis.outcomes.${v}`)) },
    { key: 'subset', label: t('search.facets.subset'), items: list('subset', f.subset, formatHtrSubset) },
    { key: 'rzp', label: t('search.facets.rzp'), items: list('rzp', f.rzp, v => v) },
    { key: 'arm', label: t('search.facets.arm'), items: list('arm', f.arm, armQuery) },
    {
      key: 'niss',
      label: t('search.facets.switch'),
      items: [
        ...values('eoNiss', f.eoNiss, () => t('analysis.eoNiss')),
        ...values('switch', f.switch, v => t(`analysis.switch.${v}`)),
      ],
    },
    { key: 'trigger', label: t('search.facets.trigger'), items: list('trigger', f.trigger, v => v) },
  ].filter(g => g.items.length > 0)
})

function toggleExpanded(name: SearchFacet) {
  expanded.value = expanded.value.includes(name)
    ? expanded.value.filter(n => n !== name)
    : [...expanded.value, name]
}

const percent = (count: number) => `${Math.round(count / data.value!.total * 100)}%`
</script>

<template>
  <div v-if="data?.total" class="bg-white dark:bg-gray-900 shadow-sm p-4 mb-4 text-xs space-y-2">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h3 class="font-bold font-poppins text-base">
        {{ $t('profile.solutionStats') }}
      </h3>
      <NuxtLink :to="searchLink()" class="text-indigo-500 hover:text-indigo-700">
        {{ $t('profile.analyzedSolutions', { total: data.total }) }}
      </NuxtLink>
    </div>
    <div v-if="averages.length" class="flex items-start gap-1 pb-2 border-b border-gray-100 dark:border-gray-800">
      <span class="w-20 shrink-0 text-gray-500">{{ $t('profile.average') }}</span>
      <div class="flex flex-wrap gap-x-4 gap-y-1">
        <span v-for="a in averages" :key="a.key">
          <span class="text-gray-500">{{ a.label }}</span>
          <span class="ml-1 font-medium text-sm">{{ a.value }}</span>
        </span>
      </div>
    </div>
    <div v-for="group in groups" :key="group.key" class="flex items-start gap-1">
      <span class="w-20 shrink-0 pt-0.5 text-gray-500">{{ group.label }}</span>
      <div class="flex flex-wrap gap-1">
        <template v-for="item in group.items" :key="item.key">
          <NuxtLink
            v-if="item.kind === 'value'"
            :to="item.to!"
            class="inline-flex items-center gap-1 px-1.5 py-0.5 bg-gray-100 dark:bg-gray-800 hover:bg-indigo-100 dark:hover:bg-indigo-900 transition-colors"
            :class="group.key === 'trigger' && 'font-mono'"
            :title="percent(item.count!)"
          >
            {{ item.label }}
            <span class="text-gray-400">{{ item.count }}</span>
          </NuxtLink>
          <button
            v-else
            class="inline-flex items-center gap-1 px-1.5 py-0.5 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900 transition-colors"
            :title="item.kind === 'more' ? $t('search.facetShowAll') : undefined"
            @click="toggleExpanded(item.facet)"
          >
            {{ item.label }}
            <span v-if="item.count !== undefined" class="text-gray-400">{{ item.count }}</span>
            <Icon :name="item.kind === 'more' ? 'heroicons:chevron-down-16-solid' : 'heroicons:chevron-up-16-solid'" size="12" />
          </button>
        </template>
      </div>
    </div>
    <MoveDistributions
      v-if="data.distribution"
      :distribution="data.distribution"
      :link="(key, filter) => searchLink({ [key]: filter })"
      class="pt-3 border-t border-gray-100 dark:border-gray-800"
    />
  </div>
</template>
