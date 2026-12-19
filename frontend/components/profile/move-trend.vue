<script setup lang="ts">
import type { Payload } from 'echarts/core'

const props = defineProps<{
  user: User
}>()

const { t, locale } = useI18n()
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')
const chartTextColor = computed(() => isDark.value ? '#d1d5db' : '#333')
const chartAxisColor = computed(() => isDark.value ? '#4b5563' : '#ccc')

const { data } = await useApi<{ moves: number, type: CompetitionType, createdAt: string }[]>(`/profile/${props.user.id}/move-stats`, {
  lazy: true,
})

const chartSettings = useLocalStorage('profile.moveTrend.chartSettings', {
  expanded: false,
  includeDNF: true,
  trimPercent: 5,
  rangeMode: 'time' as 'time' | 'attempt',
  startDate: '',
  endDate: '',
  recentAttemptCount: null as number | null,
  attemptStartIndex: 1,
  attemptEndIndex: null as number | null,
  fillCounts: true,
  yMin: null as number | null,
  yMax: null as number | null,
}, {
  initOnMounted: true,
  mergeDefaults: true,
})

const DAY_MS = 86400000

function localDateStr(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

// Slider values are UTC midnights from Date.parse('YYYY-MM-DD').
function toDateStr(ms: number) {
  return new Date(ms).toISOString().slice(0, 10)
}

const items = computed(() => (data.value ?? []).map(item => ({
  ...item,
  date: localDateStr(new Date(item.createdAt)),
})))
const minMs = computed(() => items.value.length ? Date.parse(items.value[0].date) : 0)
const maxMs = computed(() => items.value.length ? Date.parse(items.value[items.value.length - 1].date) : 0)

const rangeStartMs = computed<number>({
  get: () => (chartSettings.value.startDate ? Date.parse(chartSettings.value.startDate) : minMs.value),
  set: (value) => {
    chartSettings.value.rangeMode = 'time'
    chartSettings.value.recentAttemptCount = null
    const currentEnd = chartSettings.value.endDate ? Date.parse(chartSettings.value.endDate) : maxMs.value
    const clamped = Math.min(Math.max(value, minMs.value), currentEnd)
    chartSettings.value.startDate = clamped <= minMs.value ? '' : toDateStr(clamped)
  },
})
const rangeEndMs = computed<number>({
  get: () => (chartSettings.value.endDate ? Date.parse(chartSettings.value.endDate) : maxMs.value),
  set: (value) => {
    chartSettings.value.rangeMode = 'time'
    chartSettings.value.recentAttemptCount = null
    const currentStart = chartSettings.value.startDate ? Date.parse(chartSettings.value.startDate) : minMs.value
    const clamped = Math.max(Math.min(value, maxMs.value), currentStart)
    chartSettings.value.endDate = clamped >= maxMs.value ? '' : toDateStr(clamped)
  },
})

function setRangeMonths(months: number | null) {
  chartSettings.value.rangeMode = 'time'
  chartSettings.value.recentAttemptCount = null
  chartSettings.value.endDate = ''
  if (months == null) {
    chartSettings.value.startDate = ''
    return
  }
  const start = new Date(maxMs.value)
  start.setUTCMonth(start.getUTCMonth() - months)
  chartSettings.value.startDate = start.getTime() <= minMs.value ? '' : toDateStr(start.getTime())
}

function setRangeMode(mode: 'time' | 'attempt') {
  chartSettings.value.rangeMode = mode
  chartSettings.value.recentAttemptCount = null
  if (mode === 'attempt') {
    chartSettings.value.startDate = ''
    chartSettings.value.endDate = ''
  }
}

const availableItems = computed(() => chartSettings.value.includeDNF
  ? items.value
  : items.value.filter(item => item.moves !== DNF))

function setRecentAttemptCount(count: number) {
  setRangeMode('attempt')
  chartSettings.value.recentAttemptCount = count
  chartSettings.value.attemptStartIndex = Math.max(1, availableItems.value.length - count + 1)
  chartSettings.value.attemptEndIndex = null
}

function setAllAttemptsRange() {
  setRangeMode('attempt')
  chartSettings.value.attemptStartIndex = 1
  chartSettings.value.attemptEndIndex = null
}

const attemptMax = computed(() => Math.max(availableItems.value.length, 1))
const attemptRangeStart = computed<number>({
  get: () => Math.min(Math.max(chartSettings.value.attemptStartIndex || 1, 1), attemptMax.value),
  set: (value) => {
    chartSettings.value.rangeMode = 'attempt'
    chartSettings.value.recentAttemptCount = null
    const currentEnd = chartSettings.value.attemptEndIndex || attemptMax.value
    chartSettings.value.attemptStartIndex = Math.min(Math.max(value, 1), currentEnd)
  },
})
const attemptRangeEnd = computed<number>({
  get: () => Math.max(Math.min(chartSettings.value.attemptEndIndex || attemptMax.value, attemptMax.value), attemptRangeStart.value),
  set: (value) => {
    chartSettings.value.rangeMode = 'attempt'
    chartSettings.value.recentAttemptCount = null
    const clamped = Math.max(Math.min(value, attemptMax.value), attemptRangeStart.value)
    chartSettings.value.attemptEndIndex = clamped >= attemptMax.value ? null : clamped
  },
})
const attemptRangeCount = computed(() => attemptRangeEnd.value - attemptRangeStart.value + 1)

const sourceItems = computed(() => {
  const { rangeMode, startDate, endDate } = chartSettings.value
  if (rangeMode === 'attempt')
    return availableItems.value.slice(attemptRangeStart.value - 1, attemptRangeEnd.value)
  return availableItems.value.filter(item => (!startDate || item.date >= startDate) && (!endDate || item.date <= endDate))
})

const trimPercent = computed(() => Math.max(0, Math.min(49, Number(chartSettings.value.trimPercent) || 0)))
const trimCount = (n: number) => Math.ceil(n * trimPercent.value / 100)

const TYPE_LABELS: Partial<Record<CompetitionType, string>> = {
  [CompetitionType.WEEKLY]: 'weekly',
  [CompetitionType.DAILY]: 'daily',
  [CompetitionType.LEAGUE]: 'league',
  [CompetitionType.PERSONAL_PRACTICE]: 'practice',
  [CompetitionType.ENDLESS]: 'endless',
  [CompetitionType.FMC_CHAIN]: 'chain',
  [CompetitionType.WCA_RECONSTRUCTION]: 'wca',
  [CompetitionType.FUN_CHALLENGE]: 'fun',
}
const typeKey = (type: CompetitionType) => TYPE_LABELS[type] ?? 'other'

function toChartValue(value: number, precision = 0) {
  if (!Number.isFinite(value) || value === DNF || value <= 0)
    return null
  return Number((value / 100).toFixed(precision))
}

// Same as trimmedAverageWithDNF over each prefix, but incremental so long histories stay fast.
function runningTrimmedMeans(moves: number[]) {
  const sorted: number[] = []
  return moves.map((m) => {
    let lo = 0
    let hi = sorted.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (sorted[mid] <= m)
        lo = mid + 1
      else
        hi = mid
    }
    sorted.splice(lo, 0, m)
    const n = sorted.length
    const trim = trimCount(n)
    if (n <= trim * 2)
      return Number.NaN
    if (sorted[n - trim - 1] === DNF)
      return DNF
    let sum = 0
    for (let i = trim; i < n - trim; i++)
      sum += sorted[i]
    return Number((sum / (n - trim * 2)).toFixed(2))
  })
}

const stats = computed(() => {
  const items = sourceItems.value
  const moves = items.map(i => i.moves)
  const means = runningTrimmedMeans(moves)
  const ao5Trim = trimCount(5)
  const ao12Trim = trimCount(12)
  const results = items.map((item, i) => {
    const prefix = moves.slice(Math.max(0, i - 11), i + 1)
    return {
      index: i + 1,
      date: item.date,
      type: item.type,
      moves: item.moves,
      mo3: moNWithDNF(prefix, 3),
      ao5: trimmedAverageWithDNF(prefix.slice(-5), 5, ao5Trim),
      ao12: trimmedAverageWithDNF(prefix, 12, ao12Trim),
      mean: means[i],
    }
  })

  const types = [...new Set(items.map(i => typeKey(i.type)))]
  const countMap: Record<number, Record<string, number>> = {}
  for (const item of items) {
    const counts = countMap[item.moves] ??= {}
    const key = typeKey(item.type)
    counts[key] = (counts[key] ?? 0) + 1
  }
  const solved = Object.keys(countMap).map(Number).filter(m => m !== DNF).sort((a, b) => a - b)
  const movesList = chartSettings.value.fillCounts && solved.length > 1
    ? Array.from({ length: (solved[solved.length - 1] - solved[0]) / 100 + 1 }, (_, i) => solved[0] + i * 100)
    : solved
  if (countMap[DNF])
    movesList.push(DNF)
  return { results, types, countMap, movesList }
})

const title = computed(() => `${localeName(props.user.name, locale.value)} - ${t('profile.moveTrend.title')}`)

const dataRange = reactive({ start: 0, end: Number.POSITIVE_INFINITY })
const currentMean = computed(() => {
  const moves = stats.value.results.slice(dataRange.start, dataRange.end + 1).map(r => r.moves)
  return formatResult(trimmedAverageWithDNF(moves, 1, trimCount(moves.length)), 2)
})

function setDataRange(event: Payload) {
  const batch = (event.batch as Payload[] | undefined)?.[0] ?? event
  const length = stats.value.results.length
  dataRange.start = Math.floor(Number(batch.start ?? 0) / 100 * length)
  dataRange.end = Math.ceil(Number(batch.end ?? 100) / 100 * length)
}

const fileName = computed(() => `${localeName(props.user.name, locale.value)}-${t('profile.moveTrend.title')}`)

const toolbox = computed(() => ({
  feature: {
    saveAsImage: {
      name: `${fileName.value}.png`,
      title: t('common.saveAsImage'),
    },
  },
}))

function csvValue(value: number, precision = 0) {
  return Number.isNaN(value) ? '' : formatResult(value, precision)
}

function exportCsv() {
  const header = ['#', 'Date', 'Type', 'Moves', 'Mo3', 'Ao5', 'Ao12', 'Mean']
  const rows = stats.value.results.map(r => [
    r.index,
    r.date,
    typeKey(r.type),
    csvValue(r.moves),
    csvValue(r.mo3, 2),
    csvValue(r.ao5, 2),
    csvValue(r.ao12, 2),
    csvValue(r.mean, 2),
  ])
  const csv = [header, ...rows].map(row => row.join(',')).join('\r\n')
  // BOM so Excel detects UTF-8.
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${fileName.value}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

const lineToolbox = computed(() => ({
  feature: {
    ...toolbox.value.feature,
    myExportCsv: {
      show: true,
      title: t('common.exportCsv'),
      icon: 'path://M12 3v12m0 0l-5-5m5 5l5-5M4 17v3h16v-3',
      onclick: exportCsv,
    },
  },
}))

function yBound(value: number | string | null) {
  return value === null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value)
}

const lineOptions = computed<ECOption>(() => {
  const { results } = stats.value
  const chartMoves = results.map(r => r.moves).filter(m => m !== DNF)
  const best = chartMoves.length ? Math.min(...chartMoves) / 100 : 0
  const worst = chartMoves.length ? Math.max(...chartMoves) / 100 : 0
  const yMin = yBound(chartSettings.value.yMin)
  const yMax = yBound(chartSettings.value.yMax)
  const minMove = yMin ?? (chartMoves.length ? best - 1 : 0)
  const maxMove = yMax ?? (chartMoves.length ? worst + 1 : 1)
  // Mark points are not clipped by the grid, so drop ones outside the custom range.
  const markPoints = [
    ...(yMax == null || worst <= yMax ? [{ name: 'Worst', type: 'max' as const, itemStyle: { color: 'red' } }] : []),
    ...(yMin == null || best >= yMin ? [{ name: 'Best', type: 'min' as const, itemStyle: { color: 'green' } }] : []),
  ]
  return {
    title: {
      text: title.value,
      textStyle: { color: chartTextColor.value },
    },
    tooltip: {
      trigger: 'axis',
      formatter: (params: any) => {
        const list = Array.isArray(params) ? params : [params]
        const result = results[list[0]?.dataIndex]
        const lines = list
          .filter((item: any) => item.seriesName)
          .map((item: any) => `${item.marker}${item.seriesName}: ${item.value ?? '-'}`)
        return [result ? `#${result.index} ${result.date}` : '', ...lines].join('<br>')
      },
    },
    toolbox: lineToolbox.value,
    dataZoom: [
      { type: 'inside', xAxisIndex: [0] },
      { type: 'slider', xAxisIndex: [0], bottom: '7%', textStyle: { color: chartTextColor.value } },
    ],
    xAxis: {
      type: 'category',
      data: results.map(r => r.index),
      boundaryGap: true,
      axisTick: { alignWithLabel: true },
      axisLabel: { color: chartTextColor.value },
      axisLine: { lineStyle: { color: chartAxisColor.value } },
    },
    yAxis: {
      type: 'value',
      min: minMove,
      max: maxMove,
      minInterval: 1,
      axisLabel: { color: chartTextColor.value },
      axisLine: { lineStyle: { color: chartAxisColor.value } },
      splitLine: { lineStyle: { color: chartAxisColor.value } },
    },
    legend: {
      bottom: '0%',
      textStyle: { color: chartTextColor.value },
    },
    grid: {
      left: '20px',
      right: '40px',
      containLabel: true,
    },
    series: [
      {
        name: t('endless.stats.moves'),
        showSymbol: false,
        type: 'line',
        data: results.map(r => toChartValue(r.moves)),
        markPoint: { data: markPoints },
      },
      { name: 'Mo3', showSymbol: false, type: 'line', data: results.map(r => toChartValue(r.mo3, 2)) },
      { name: 'Ao5', showSymbol: false, type: 'line', data: results.map(r => toChartValue(r.ao5, 2)) },
      { name: 'Ao12', showSymbol: false, type: 'line', data: results.map(r => toChartValue(r.ao12, 2)) },
      { name: t('result.mean'), showSymbol: false, type: 'line', data: results.map(r => toChartValue(r.mean, 2)) },
      {
        type: 'line',
        data: [],
        markLine: {
          data: [
            {
              name: t('endless.stats.moves'),
              yAxis: currentMean.value,
              lineStyle: { color: 'rgb(99, 102, 241)' },
            },
          ],
        },
      },
    ],
  }
})

const barOptions = computed<ECOption>(() => {
  const { results, types, countMap, movesList } = stats.value
  return {
    title: {
      text: title.value,
      subtext: `${t('common.total')}: ${results.length}`,
      textStyle: { color: chartTextColor.value },
    },
    tooltip: {
      trigger: 'axis',
    },
    toolbox: toolbox.value,
    legend: {
      bottom: '0%',
      textStyle: { color: chartTextColor.value },
    },
    grid: {
      left: '3%',
      right: '3%',
      containLabel: true,
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: chartTextColor.value },
      axisLine: { lineStyle: { color: chartAxisColor.value } },
      splitLine: { lineStyle: { color: chartAxisColor.value } },
    },
    xAxis: {
      type: 'category',
      data: movesList.map(m => formatResult(m)),
      axisLabel: { color: chartTextColor.value },
      axisLine: { lineStyle: { color: chartAxisColor.value } },
    },
    series: types.map(type => ({
      name: t(`profile.annual.types.${type}`),
      type: 'bar',
      stack: 'Total',
      data: movesList.map(m => countMap[m]?.[type] ?? 0),
    })),
  }
})
</script>

<template>
  <div v-if="items.length" class="bg-white dark:bg-gray-900 shadow-sm p-4 mb-4">
    <h3 class="font-bold font-poppins text-base mb-2">
      {{ $t('profile.moveTrend.title') }}
      <span class="text-xs font-normal text-gray-500">{{ $t('profile.moveTrend.description', { total: items.length }) }}</span>
    </h3>
    <div class="mb-4">
      <button
        class="bg-indigo-500 hover:bg-indigo-600 text-white px-4 py-2 shadow-md hover:shadow-lg transition-all duration-200 text-xs"
        @click="chartSettings.expanded = !chartSettings.expanded"
      >
        {{ chartSettings.expanded ? 'Hide chart options' : 'Show chart options' }}
      </button>
    </div>
    <div v-if="chartSettings.expanded" class="mb-4 flex flex-wrap items-center gap-3 text-sm">
      <label class="flex items-center gap-2 text-gray-600">
        <span>{{ $t('result.chartOptions.includeDNF') }}</span>
        <input
          v-model="chartSettings.includeDNF"
          type="checkbox"
          class="border-gray-300 text-indigo-500 focus:ring-2 focus:ring-indigo-200/50"
        >
      </label>
      <label class="flex items-center gap-2 text-gray-600">
        <span>{{ $t('result.chartOptions.fillCounts') }}</span>
        <input
          v-model="chartSettings.fillCounts"
          type="checkbox"
          class="border-gray-300 text-indigo-500 focus:ring-2 focus:ring-indigo-200/50"
        >
      </label>
      <label class="flex items-center gap-2 text-gray-600">
        <span>{{ $t('result.chartOptions.trim') }}</span>
        <div class="relative w-20">
          <input
            v-model.number="chartSettings.trimPercent"
            type="number"
            min="0"
            max="49"
            class="block w-full pr-7 shadow-sm border-gray-300 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
          >
          <span class="absolute inset-y-0 right-2 flex items-center text-sm text-gray-500 pointer-events-none">%</span>
        </div>
      </label>
      <div class="flex items-center gap-2 text-gray-600">
        <span>{{ $t('result.chartOptions.yRange') }}</span>
        <input
          v-model.number="chartSettings.yMin"
          type="number"
          min="0"
          placeholder="auto"
          class="block w-20 shadow-sm border-gray-300 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
        >
        <span>~</span>
        <input
          v-model.number="chartSettings.yMax"
          type="number"
          min="0"
          placeholder="auto"
          class="block w-20 shadow-sm border-gray-300 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
        >
      </div>
    </div>
    <div v-if="chartSettings.expanded" class="mb-4 flex flex-col gap-2 text-sm">
      <div class="flex flex-wrap items-center gap-2">
        <button
          class="px-3 py-1 shadow-md hover:shadow-lg transition-all duration-200 text-xs"
          :class="chartSettings.rangeMode === 'time' ? 'bg-indigo-500 hover:bg-indigo-600 text-white' : 'bg-gray-200 hover:bg-gray-300 text-gray-700'"
          @click="setRangeMode('time')"
        >
          {{ $t('result.chartOptions.timeRange') }}
        </button>
        <button
          class="px-3 py-1 shadow-md hover:shadow-lg transition-all duration-200 text-xs"
          :class="chartSettings.rangeMode === 'attempt' ? 'bg-indigo-500 hover:bg-indigo-600 text-white' : 'bg-gray-200 hover:bg-gray-300 text-gray-700'"
          @click="setRangeMode('attempt')"
        >
          {{ $t('result.chartOptions.attemptRange') }}
        </button>
      </div>
      <template v-if="chartSettings.rangeMode === 'time'">
        <div class="flex flex-wrap items-center gap-2">
          <button
            class="bg-indigo-500 hover:bg-indigo-600 text-white px-3 py-1 shadow-md hover:shadow-lg transition-all duration-200 text-xs"
            @click="setRangeMonths(3)"
          >
            {{ $t('result.chartOptions.last3Months') }}
          </button>
          <button
            class="bg-indigo-500 hover:bg-indigo-600 text-white px-3 py-1 shadow-md hover:shadow-lg transition-all duration-200 text-xs"
            @click="setRangeMonths(12)"
          >
            {{ $t('result.chartOptions.lastYear') }}
          </button>
          <button
            class="bg-indigo-500 hover:bg-indigo-600 text-white px-3 py-1 shadow-md hover:shadow-lg transition-all duration-200 text-xs"
            @click="setRangeMonths(null)"
          >
            {{ $t('result.chartOptions.allRange') }}
          </button>
          <span class="font-mono text-gray-600">
            {{ toDateStr(rangeStartMs) }} ~ {{ toDateStr(rangeEndMs) }}
          </span>
        </div>
        <RangeSlider
          v-if="maxMs > minMs"
          v-model:start="rangeStartMs"
          v-model:end="rangeEndMs"
          :min="minMs"
          :max="maxMs"
          :step="DAY_MS"
        />
      </template>
      <template v-else>
        <div class="flex flex-wrap items-center gap-2">
          <button
            class="bg-indigo-500 hover:bg-indigo-600 text-white px-3 py-1 shadow-md hover:shadow-lg transition-all duration-200 text-xs"
            @click="setRecentAttemptCount(100)"
          >
            {{ $t('result.chartOptions.recentAttempts', { count: 100 }) }}
          </button>
          <button
            class="bg-indigo-500 hover:bg-indigo-600 text-white px-3 py-1 shadow-md hover:shadow-lg transition-all duration-200 text-xs"
            @click="setRecentAttemptCount(50)"
          >
            {{ $t('result.chartOptions.recentAttempts', { count: 50 }) }}
          </button>
          <button
            class="bg-indigo-500 hover:bg-indigo-600 text-white px-3 py-1 shadow-md hover:shadow-lg transition-all duration-200 text-xs"
            @click="setAllAttemptsRange"
          >
            {{ $t('result.chartOptions.allRange') }}
          </button>
          <span class="font-mono text-gray-600">
            {{ $t('result.chartOptions.attemptRangeLabel', { selected: attemptRangeCount, start: attemptRangeStart, end: attemptRangeEnd, total: availableItems.length }) }}
          </span>
        </div>
        <RangeSlider
          v-model:start="attemptRangeStart"
          v-model:end="attemptRangeEnd"
          :min="1"
          :max="attemptMax"
        />
      </template>
    </div>
    <div class="h-[480px]">
      <VChart :option="lineOptions" autoresize @datazoom="setDataRange" />
    </div>
    <div class="h-[350px]">
      <VChart :option="barOptions" autoresize />
    </div>
  </div>
</template>
