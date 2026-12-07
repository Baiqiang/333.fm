<script setup lang="ts">
import type { HTRTrigger, HTRTriggerMetric } from '~/utils/htr-triggers'

const { t } = useI18n()
useSeoMeta({
  title: t('tools.htrTriggers.title'),
})
useHead({ htmlAttrs: { style: 'scrollbar-gutter: stable' } })

const triggers = getHTRTriggers()
const QT_OPTIONS = [0, 1, 2, 3, 4, 5]
const EDGE_OPTIONS = [0, 2, 4, 6, 8]

type SortKey = 'default' | 'moves' | HTRTriggerMetric

const route = useRoute()
const router = useRouter()
const selectedName = computed({
  get: () => typeof route.query.subset === 'string' ? route.query.subset : undefined,
  set: subset => router.replace({ query: { ...route.query, subset } }),
})
const selected = computed(() => triggers.find(r => r.name === selectedName.value))

const view = ref<'table' | 'cards'>('table')
const qts = ref<number[]>([])
const groups = ref<string[]>([])
const edges = ref<number[]>([])
const sortKey = ref<SortKey>('default')
const sortDir = ref<1 | -1>(1)

function toggled<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter(v => v !== value) : [...list, value]
}

function reset() {
  qts.value = []
  groups.value = []
  edges.value = []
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

function sortValue(row: HTRTrigger, key: SortKey) {
  if (key === 'default')
    return triggers.indexOf(row)
  if (key === 'moves')
    return row.moves
  return row.metrics[key]
}

const rows = computed(() => {
  return triggers
    .filter(r => qts.value.length === 0 || qts.value.includes(r.qt))
    .filter(r => groups.value.length === 0 || groups.value.includes(r.group))
    .filter(r => edges.value.length === 0 || edges.value.some(n => r.edges.split('/').includes(`${n}e`)))
    .sort((a, b) => (sortValue(a, sortKey.value) - sortValue(b, sortKey.value)) * sortDir.value)
})

const ranges = Object.fromEntries(HTR_TRIGGER_METRICS.map((key) => {
  const values = triggers.map(r => r.metrics[key])
  return [key, { min: Math.min(...values), max: Math.max(...values) }]
})) as Record<HTRTriggerMetric, { min: number, max: number }>

function heat(key: HTRTriggerMetric, value: number) {
  const { min, max } = ranges[key]
  return { background: `rgba(99, 102, 241, ${((value - min) / (max - min) * 0.45).toFixed(3)})` }
}

function sortIcon(key: SortKey) {
  if (sortKey.value !== key)
    return 'mdi:unfold-more-horizontal'
  return sortDir.value === 1 ? 'mdi:arrow-up' : 'mdi:arrow-down'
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
      {{ $t('tools.htrTriggers.title') }}
    </Heading1>
    <p class="text-sm text-gray-600 mb-3">
      {{ $t('tools.htrTriggers.description') }}
    </p>
    <div class="bg-white shadow-md p-3 border-l-4 border-indigo-500 text-sm mb-6 space-y-1">
      <div>
        <span class="text-gray-500 mr-1">{{ $t('tools.htrTriggers.source') }}</span>
        <a :href="HTR_TRIGGER_SOURCE.url" target="_blank" rel="noopener" class="text-indigo-500 hover:underline font-semibold">
          {{ HTR_TRIGGER_SOURCE.title }}
          <Icon name="mdi:open-in-new" class="align-[-2px]" />
        </a>
        <span class="text-gray-400 mx-1">·</span>
        <a :href="HTR_TRIGGER_SOURCE.statsUrl" target="_blank" rel="noopener" class="text-indigo-500 hover:underline">
          Stats
        </a>
      </div>
      <div>
        <span class="text-gray-500 mr-1">{{ $t('tools.htrTriggers.author') }}</span>
        <span class="font-semibold">{{ HTR_TRIGGER_SOURCE.author }}</span>
      </div>
      <div>
        <span class="text-gray-500 mr-1">{{ $t('tools.htrTriggers.data') }}</span>
        <span>{{ $t('tools.htrTriggers.dataNote', { n: DR_STATE_COUNT.toLocaleString('en-US') }) }}</span>
      </div>
      <div class="text-xs text-gray-500">
        {{ $t('tools.htrTriggers.related') }}
        <a :href="HTR_TRIGGER_SOURCE.relatedUrl" target="_blank" rel="noopener" class="text-indigo-500 hover:underline">Jay's Doc</a>
        ·
        <NuxtLink to="/tools/htr-subset-stats" class="text-indigo-500 hover:underline">
          {{ $t('tools.htrSubsetStats.title') }}
        </NuxtLink>
      </div>
    </div>

    <div class="bg-white shadow-md p-4 mb-4 space-y-3 text-sm">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="w-24 shrink-0 font-semibold text-gray-600">{{ $t('tools.htrTriggers.filter.qt') }}</span>
        <button
          v-for="v in QT_OPTIONS"
          :key="v"
          class="px-2.5 py-1 border font-mono transition-all duration-200"
          :class="chipClass(qts.includes(v))"
          @click="qts = toggled(qts, v)"
        >
          {{ v }}QT
        </button>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="w-24 shrink-0 font-semibold text-gray-600">{{ $t('tools.htrTriggers.filter.corners') }}</span>
        <button
          v-for="g in HTR_SUBSET_GROUPS"
          :key="g"
          class="px-2.5 py-1 border font-mono transition-all duration-200"
          :class="chipClass(groups.includes(g))"
          @click="groups = toggled(groups, g)"
        >
          <span class="inline-block w-2 h-2 rounded-full mr-1" :class="HTR_GROUP_STYLES[g].bg" />
          {{ formatHtrSubset(g) }}
        </button>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="w-24 shrink-0 font-semibold text-gray-600">{{ $t('tools.htrTriggers.filter.edges') }}</span>
        <button
          v-for="v in EDGE_OPTIONS"
          :key="v"
          class="px-2.5 py-1 border font-mono transition-all duration-200"
          :class="chipClass(edges.includes(v))"
          @click="edges = toggled(edges, v)"
        >
          {{ v }}e
        </button>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-gray-500">{{ $t('tools.htrTriggers.count', { n: rows.length, total: triggers.length }) }}</span>
          <button class="text-indigo-500 hover:underline" @click="reset">
            {{ $t('tools.htrTriggers.reset') }}
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <select
            v-if="view === 'cards'"
            :value="sortKey"
            class="shadow-sm border-gray-300 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50 py-1 pl-2 pr-8 border text-sm"
            @change="sortKey = ($event.target as HTMLSelectElement).value as SortKey"
          >
            <option value="default">
              {{ $t('tools.htrTriggers.sort.default') }}
            </option>
            <option value="moves">
              {{ $t('tools.htrTriggers.column.moves') }}
            </option>
            <option v-for="key in HTR_TRIGGER_METRICS" :key="key" :value="key">
              {{ $t(`tools.htrTriggers.metric.${key}`) }}
            </option>
          </select>
          <button
            v-if="view === 'cards'"
            class="px-2 py-1 border border-gray-300 text-gray-600 hover:bg-gray-50"
            @click="sortDir = sortDir === 1 ? -1 : 1"
          >
            <Icon :name="sortDir === 1 ? 'mdi:sort-ascending' : 'mdi:sort-descending'" />
          </button>
          <button
            v-for="v in (['table', 'cards'] as const)"
            :key="v"
            class="px-3 py-1 border transition-all duration-200"
            :class="chipClass(view === v)"
            @click="view = v"
          >
            {{ $t(`tools.htrTriggers.view.${v}`) }}
          </button>
        </div>
      </div>
    </div>

    <p class="text-xs text-gray-500 mb-2">
      {{ $t('tools.htrTriggers.legend') }}
      {{ $t('tools.htrTriggers.clickHint') }}
    </p>

    <div v-if="rows.length === 0" class="bg-white shadow-md p-6 text-center text-gray-400">
      {{ $t('tools.htrTriggers.empty') }}
    </div>

    <div v-else-if="view === 'table'" class="bg-white shadow-md overflow-x-auto">
      <table class="w-full text-sm tabular-nums [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap">
        <thead class="bg-indigo-500 text-white">
          <tr>
            <th class="p-2 text-left cursor-pointer select-none" @click="sortBy('default')">
              {{ $t('tools.htrTriggers.column.subset') }}
              <Icon :name="sortIcon('default')" class="align-[-2px] opacity-70" />
            </th>
            <th class="p-2 text-left cursor-pointer select-none" @click="sortBy('moves')">
              {{ $t('tools.htrTriggers.column.trigger') }}
              <Icon :name="sortIcon('moves')" class="align-[-2px] opacity-70" />
            </th>
            <th
              v-for="key in HTR_TRIGGER_METRICS"
              :key="key"
              class="p-2 text-right cursor-pointer select-none"
              :class="key === 'htrDiff' ? 'border-l border-indigo-300' : ''"
              :title="$t(`tools.htrTriggers.metricHint.${key}`)"
              @click="sortBy(key)"
            >
              {{ $t(`tools.htrTriggers.metric.${key}`) }}
              <Icon :name="sortIcon(key)" class="align-[-2px] opacity-70" />
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in rows"
            :key="r.name"
            class="border-t border-gray-100 hover:bg-gray-50 cursor-pointer"
            @click="selectedName = r.name"
          >
            <td class="px-2 py-1">
              <div class="flex items-center gap-2">
                <HtrTriggerCube :trigger="r.trigger" class="w-14 h-16 shrink-0" />
                <span class="inline-block w-2 h-2 rounded-full shrink-0" :class="HTR_GROUP_STYLES[r.group].bg" />
                <span class="font-semibold">{{ formatHtrSubset(r.name) }}</span>
                <span class="text-xs text-gray-500">{{ r.qt }}QT</span>
              </div>
            </td>
            <td class="px-2 py-1 font-mono">
              {{ r.trigger }}
              <span class="text-gray-400">({{ r.moves }})</span>
            </td>
            <td
              v-for="key in HTR_TRIGGER_METRICS"
              :key="key"
              class="px-2 py-1 text-right"
              :class="key === 'htrDiff' ? 'border-l border-gray-200' : ''"
              :style="heat(key, r.metrics[key])"
              :title="key === 'probability' ? $t('tools.htrTriggers.states', { n: r.count.toLocaleString('en-US') }) : undefined"
            >
              <HtrTriggerPercent v-if="key === 'probability'" :share="r.metrics[key]" />
              <template v-else>
                {{ r.metrics[key].toFixed(3) }}
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      <div
        v-for="r in rows"
        :key="r.name"
        class="bg-white shadow-md p-3 border-l-4 cursor-pointer transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5"
        :class="HTR_GROUP_STYLES[r.group].border"
        @click="selectedName = r.name"
      >
        <div class="flex items-baseline justify-between gap-2">
          <span class="font-poppins font-semibold">{{ formatHtrSubset(r.name) }}</span>
          <span class="text-xs text-gray-500">{{ r.qt }}QT</span>
        </div>
        <HtrTriggerCube :trigger="r.trigger" class="w-24 h-28 mx-auto my-2" />
        <div class="font-mono text-sm text-center mb-2">
          {{ r.trigger }}
          <span class="text-gray-400">({{ r.moves }})</span>
        </div>
        <div class="grid grid-cols-2 gap-x-2 text-xs tabular-nums border-t border-gray-100 pt-2">
          <template v-for="key in HTR_TRIGGER_METRICS" :key="key">
            <span class="text-gray-500 truncate" :class="sortKey === key ? 'font-semibold text-indigo-500' : ''">{{ $t(`tools.htrTriggers.metric.${key}`) }}</span>
            <span class="text-right" :class="sortKey === key ? 'font-semibold text-indigo-500' : ''">
              <HtrTriggerPercent v-if="key === 'probability'" :share="r.metrics[key]" />
              <template v-else>{{ r.metrics[key].toFixed(3) }}</template>
            </span>
          </template>
        </div>
      </div>
    </div>

    <dl class="mt-4 text-xs text-gray-500 grid sm:grid-cols-2 gap-x-6 gap-y-1">
      <div v-for="key in HTR_TRIGGER_METRICS" :key="key">
        <dt class="inline font-semibold">
          {{ $t(`tools.htrTriggers.metric.${key}`) }}:
        </dt>
        <dd class="inline">
          {{ $t(`tools.htrTriggers.metricHint.${key}`) }}
        </dd>
      </div>
    </dl>

    <ClientOnly>
      <Transition name="htr-trigger-detail">
        <HtrTriggerDetail
          v-if="selected"
          :trigger="selected"
          @close="selectedName = undefined"
        />
      </Transition>
    </ClientOnly>
  </div>
</template>
