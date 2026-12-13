<script setup lang="ts">
const { t } = useI18n()
useSeoMeta({
  title: t('tools.drCaseLengths.title'),
})
useHead({ htmlAttrs: { style: 'scrollbar-gutter: stable' } })

type SliceLayout = 'fb' | 'rl' | 'x'
/** `[rzp, arm, shortPairs, longPairs, hollowPairs, sliceLayout, optimalMoves, count]` */
type StatRow = [string, string, number, number, number, SliceLayout | null, number, number]
type FilterDim = 'rzpc' | 'rzpe' | 'armc' | 'arme' | 'short' | 'long' | 'hollow' | 'slice'
type GroupDim = 'rzp' | 'arm' | 'short' | 'long' | 'hollow' | 'slice'
type SortKey = 'default' | 'count' | 'average'

const FILTER_DIMS: FilterDim[] = ['rzpc', 'rzpe', 'armc', 'arme', 'short', 'long', 'hollow', 'slice']
const GROUP_DIMS: GroupDim[] = ['rzp', 'arm', 'short', 'long', 'hollow', 'slice']
const NO_SLICE = 'none'
const DEFAULT_GROUP: GroupDim[] = ['arm']
const SORT_KEYS: SortKey[] = ['default', 'count', 'average']

const { data } = await useApi<StatRow[]>('/dr-trigger/stats')
const stats = computed(() => data.value ?? [])

function dimValue(r: StatRow, dim: FilterDim | GroupDim): string {
  switch (dim) {
    case 'rzp': return r[0]
    case 'rzpc': return r[0][0]
    case 'rzpe': return r[0][2]
    case 'arm': return r[1]
    case 'armc': return r[1][0]
    case 'arme': return r[1][1]
    case 'short': return String(r[2])
    case 'long': return String(r[3])
    case 'hollow': return String(r[4])
    case 'slice': return r[5] ?? NO_SLICE
  }
}

function compare(a: string, b: string) {
  return Number(b === NO_SLICE) - Number(a === NO_SLICE) || a.localeCompare(b, 'en', { numeric: true })
}

const filterOptions = computed(() => Object.fromEntries(FILTER_DIMS.map(dim =>
  [dim, [...new Set(stats.value.map(r => dimValue(r, dim)))].sort(compare)],
)) as Record<FilterDim, string[]>)

const route = useRoute()
const router = useRouter()

/** Comma-separated query values: `group=rzp,arm`, `short=2,3`; `group=none` for no grouping. */
function queryList(key: string): string[] | undefined {
  const value = route.query[key]
  return typeof value === 'string' ? value.split(',').filter(Boolean) : undefined
}

const groupQuery = queryList('group')
const groupBy = ref<GroupDim[]>(groupQuery
  ? GROUP_DIMS.filter(d => groupQuery.includes(d))
  : DEFAULT_GROUP)
const filters = reactive(Object.fromEntries(FILTER_DIMS.map(dim => [dim, queryList(dim) ?? []]))) as Record<FilterDim, string[]>
const sortKey = ref<SortKey>(SORT_KEYS.find(k => k === route.query.sort) ?? 'default')
const sortDir = ref<1 | -1>(route.query.dir === 'desc' ? -1 : 1)

const stateQuery = computed(() => {
  const query: Record<string, string> = {}
  if (groupBy.value.join() !== DEFAULT_GROUP.join())
    query.group = groupBy.value.join(',') || 'none'
  FILTER_DIMS.forEach((dim) => {
    if (filters[dim].length)
      query[dim] = [...filters[dim]].sort(compare).join(',')
  })
  if (sortKey.value !== 'default')
    query.sort = sortKey.value
  if (sortDir.value === -1)
    query.dir = 'desc'
  return query
})

watch(stateQuery, query => router.replace({ query }))

function toggled<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter(v => v !== value) : [...list, value]
}

function toggleGroup(dim: GroupDim) {
  groupBy.value = GROUP_DIMS.filter(d => d === dim ? !groupBy.value.includes(d) : groupBy.value.includes(d))
}

function reset() {
  groupBy.value = DEFAULT_GROUP
  FILTER_DIMS.forEach(dim => filters[dim] = [])
  sortKey.value = 'default'
  sortDir.value = 1
}

function sortBy(key: SortKey) {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 1 ? -1 : 1
  }
  else {
    sortKey.value = key
    sortDir.value = 1
  }
}

function sortIcon(key: SortKey) {
  if (sortKey.value !== key)
    return 'mdi:unfold-more-horizontal'
  return sortDir.value === 1 ? 'mdi:arrow-up' : 'mdi:arrow-down'
}

const filtered = computed(() => stats.value.filter(r =>
  FILTER_DIMS.every(dim => filters[dim].length === 0 || filters[dim].includes(dimValue(r, dim))),
))

interface Group {
  key: string
  values: string[]
  /** Cases by optimal length. */
  counts: number[]
  total: number
  average: number
}

function summarize(rows: StatRow[], values: string[]): Group {
  const counts: number[] = []
  let total = 0
  let sum = 0
  for (const r of rows) {
    counts[r[6]] = (counts[r[6]] ?? 0) + r[7]
    total += r[7]
    sum += r[6] * r[7]
  }
  return { key: values.join('|'), values, counts, total, average: total ? sum / total : 0 }
}

const summary = computed(() => summarize(filtered.value, []))
const overall = computed(() => summarize(stats.value, []))

const groups = computed(() => {
  const byKey = new Map<string, StatRow[]>()
  for (const r of filtered.value) {
    const key = groupBy.value.map(dim => dimValue(r, dim)).join('|')
    if (!byKey.has(key))
      byKey.set(key, [])
    byKey.get(key)!.push(r)
  }
  return [...byKey].map(([key, rows]) => summarize(rows, key ? key.split('|') : []))
})

const rows = computed(() => [...groups.value].sort((a, b) => {
  const diff = sortKey.value === 'count'
    ? a.total - b.total
    : sortKey.value === 'average'
      ? a.average - b.average
      : a.values.map((v, i) => compare(v, b.values[i])).find(c => c !== 0) ?? 0
  return diff * sortDir.value
}))

const lengths = computed(() => summary.value.counts.flatMap((n, length) => n ? [length] : []))

const averageRange = computed(() => {
  const values = rows.value.map(r => r.average)
  return { min: Math.min(...values), max: Math.max(...values) }
})

function averageHeat(value: number) {
  const { min, max } = averageRange.value
  if (max <= min)
    return {}
  return { background: `rgba(99, 102, 241, ${((value - min) / (max - min) * 0.45).toFixed(3)})` }
}

function shareHeat(share: number) {
  return { background: `rgba(99, 102, 241, ${(Math.sqrt(share) * 0.9).toFixed(3)})` }
}

function percent(share: number) {
  return formatSharePercent(share, share < 0.01 ? 2 : 1)
}

function percentSign(share: number) {
  return `${formatSharePercent(share, 2)}%`
}

function formatValue(dim: FilterDim | GroupDim, value: string) {
  if (dim === 'arm')
    return formatArm(value)
  if (dim === 'slice')
    return value === NO_SLICE ? t('tools.drCaseLengths.sliceNone') : t(`drTrigger.cases.sliceLayouts.${value}`)
  if (dim === 'rzpc' || dim === 'armc')
    return `${value}c`
  if (dim === 'rzpe' || dim === 'arme')
    return `${value}e`
  return value
}

/** Cases page query of a group: its own values plus the filters with a single value. */
function casesLink(g: Group) {
  const values: Partial<Record<FilterDim, string>> = {}
  FILTER_DIMS.forEach((dim) => {
    if (filters[dim].length === 1)
      values[dim] = filters[dim][0]
  })
  groupBy.value.forEach((dim, i) => {
    const v = g.values[i]
    if (dim === 'rzp')
      Object.assign(values, { rzpc: v[0], rzpe: v[2] })
    else if (dim === 'arm')
      Object.assign(values, { armc: v[0], arme: v[1] })
    else
      values[dim] = v
  })
  if (values.slice === NO_SLICE)
    delete values.slice
  return { path: '/dr-trigger/cases', query: { merged: 'false', ...values } }
}

function chipClass(active: boolean) {
  return active
    ? 'bg-indigo-500 text-white border-indigo-500'
    : 'border-gray-300 text-gray-600 hover:bg-gray-50'
}
</script>

<template>
  <div class="pb-20">
    <Heading1>
      {{ $t('tools.drCaseLengths.title') }}
    </Heading1>
    <p class="text-sm text-gray-600 mb-4">
      {{ $t('tools.drCaseLengths.description') }}
      <NuxtLink to="/dr-trigger/cases" class="text-indigo-500 hover:underline">
        {{ $t('drTrigger.cases.title') }}
      </NuxtLink>
    </p>

    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
      <div class="bg-white shadow-md p-3 border-l-4 border-indigo-500">
        <div class="text-xl font-poppins font-semibold tabular-nums">
          {{ summary.total.toLocaleString('en-US') }}
        </div>
        <div class="text-xs text-gray-500">
          {{ $t('tools.drCaseLengths.cases') }}
        </div>
      </div>
      <div class="bg-white shadow-md p-3 border-l-4 border-indigo-500">
        <div class="text-xl font-poppins font-semibold tabular-nums">
          {{ overall.total ? percentSign(summary.total / overall.total) : '' }}
        </div>
        <div class="text-xs text-gray-500">
          {{ $t('tools.drCaseLengths.share') }}
        </div>
      </div>
      <div class="bg-white shadow-md p-3 border-l-4 border-indigo-500">
        <div class="text-xl font-poppins font-semibold tabular-nums">
          {{ summary.average.toFixed(3) }}
        </div>
        <div class="text-xs text-gray-500">
          {{ $t('tools.drCaseLengths.average') }}
        </div>
      </div>
      <div class="bg-white shadow-md p-3 border-l-4 border-indigo-500">
        <div class="text-xl font-poppins font-semibold tabular-nums">
          {{ overall.average.toFixed(3) }}
        </div>
        <div class="text-xs text-gray-500">
          {{ $t('tools.drCaseLengths.overallAverage') }}
        </div>
      </div>
    </div>

    <div class="bg-white shadow-md p-4 mb-4 space-y-3 text-sm">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="w-24 shrink-0 font-semibold text-gray-600">{{ $t('tools.drCaseLengths.groupBy') }}</span>
        <button
          v-for="dim in GROUP_DIMS"
          :key="dim"
          class="px-2.5 py-1 border transition-all duration-200"
          :class="chipClass(groupBy.includes(dim))"
          @click="toggleGroup(dim)"
        >
          {{ $t(`tools.drCaseLengths.dim.${dim}`) }}
        </button>
      </div>
      <div class="pt-2 border-t border-gray-100 space-y-2">
        <div v-for="dim in FILTER_DIMS" :key="dim" class="flex flex-wrap items-center gap-1.5">
          <span class="w-24 shrink-0 font-semibold text-gray-600">{{ $t(`tools.drCaseLengths.dim.${dim}`) }}</span>
          <button
            v-for="v in filterOptions[dim]"
            :key="v"
            class="px-2 py-0.5 border font-mono transition-all duration-200"
            :class="chipClass(filters[dim].includes(v))"
            @click="filters[dim] = toggled(filters[dim], v)"
          >
            {{ formatValue(dim, v) }}
          </button>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
        <span class="text-gray-500">{{ $t('tools.drCaseLengths.groups', { n: rows.length }) }}</span>
        <button class="text-indigo-500 hover:underline" @click="reset">
          {{ $t('tools.drCaseLengths.reset') }}
        </button>
      </div>
    </div>

    <p class="text-xs text-gray-500 mb-2">
      {{ $t('tools.drCaseLengths.legend') }}
    </p>

    <div v-if="rows.length === 0" class="bg-white shadow-md p-6 text-center text-gray-400">
      {{ $t('tools.drCaseLengths.empty') }}
    </div>

    <div v-else class="bg-white shadow-md overflow-x-auto">
      <table class="w-full text-sm tabular-nums [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
        <thead class="bg-indigo-500 text-white">
          <tr>
            <th
              v-for="dim in groupBy"
              :key="dim"
              class="p-2 text-left cursor-pointer select-none"
              @click="sortBy('default')"
            >
              {{ $t(`tools.drCaseLengths.dim.${dim}`) }}
            </th>
            <th v-if="groupBy.length === 0" class="p-2 text-left" />
            <th class="p-2 text-right cursor-pointer select-none" @click="sortBy('count')">
              {{ $t('tools.drCaseLengths.column.count') }}
              <Icon :name="sortIcon('count')" class="align-[-2px] opacity-70" />
            </th>
            <th class="p-2 text-right cursor-pointer select-none" @click="sortBy('average')">
              {{ $t('tools.drCaseLengths.column.average') }}
              <Icon :name="sortIcon('average')" class="align-[-2px] opacity-70" />
            </th>
            <th v-for="n in lengths" :key="n" class="p-2 text-center min-w-12 border-l border-indigo-400">
              {{ n }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in rows"
            :key="r.key"
            class="border-t border-gray-100 hover:bg-gray-50 cursor-pointer"
            @click="navigateTo(casesLink(r))"
          >
            <td v-for="(dim, i) in groupBy" :key="dim" class="px-2 py-1 font-mono font-semibold">
              {{ formatValue(dim, r.values[i]) }}
            </td>
            <td v-if="groupBy.length === 0" class="px-2 py-1 font-semibold">
              {{ $t('tools.drCaseLengths.all') }}
            </td>
            <td class="px-2 py-1 text-right" :title="summary.total ? percentSign(r.total / summary.total) : ''">
              {{ r.total.toLocaleString('en-US') }}
            </td>
            <td class="px-2 py-1 text-right font-semibold" :style="averageHeat(r.average)">
              {{ r.average.toFixed(3) }}
            </td>
            <td
              v-for="n in lengths"
              :key="n"
              class="px-1 py-1 text-center text-xs border-l border-gray-100"
              :style="r.counts[n] ? shareHeat(r.counts[n] / r.total) : {}"
              :class="(r.counts[n] ?? 0) / r.total > 0.3 ? 'text-white' : ''"
              :title="r.counts[n] ? r.counts[n].toLocaleString('en-US') : ''"
            >
              {{ r.counts[n] ? percent(r.counts[n] / r.total) : '' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="mt-4 text-xs text-gray-500">
      {{ $t('drTrigger.cases.sliceLayoutNote') }}
    </p>
  </div>
</template>
