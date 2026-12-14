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

const { data } = await useApi<{ moves: number, type: CompetitionType }[]>(`/profile/${props.user.id}/move-stats`, {
  lazy: true,
})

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

// Same as totalMeanWithDNF, but incremental so long histories stay fast.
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
    const trim = Math.ceil(n * 0.05)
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
  const items = data.value ?? []
  const moves = items.map(i => i.moves)
  const means = runningTrimmedMeans(moves)
  const results = items.map((item, i) => {
    const prefix = moves.slice(Math.max(0, i - 11), i + 1)
    return {
      index: i + 1,
      moves: item.moves,
      mo3: i >= 2 ? moNWithDNF(prefix, 3) : Number.NaN,
      ao5: i >= 4 ? aoNWithDNF(prefix, 5) : Number.NaN,
      ao12: i >= 11 ? aoNWithDNF(prefix, 12) : Number.NaN,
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
  const movesList = Object.keys(countMap).map(Number).sort((a, b) => a - b)
  return { results, types, countMap, movesList }
})

const title = computed(() => `${localeName(props.user.name, locale.value)} - ${t('profile.moveTrend.title')}`)

const dataRange = reactive({ start: 0, end: Number.POSITIVE_INFINITY })
const currentMean = computed(() => {
  const moves = stats.value.results.slice(dataRange.start, dataRange.end + 1).map(r => r.moves)
  return formatResult(totalMeanWithDNF(moves), 2)
})

function setDataRange(event: Payload) {
  const batch = (event.batch as Payload[] | undefined)?.[0] ?? event
  const length = stats.value.results.length
  dataRange.start = Math.floor(Number(batch.start ?? 0) / 100 * length)
  dataRange.end = Math.ceil(Number(batch.end ?? 100) / 100 * length)
}

const toolbox = computed(() => ({
  feature: {
    saveAsImage: {
      name: `${localeName(props.user.name, locale.value)}-${t('profile.moveTrend.title')}.png`,
      title: t('common.saveAsImage'),
    },
  },
}))

const lineOptions = computed<ECOption>(() => {
  const { results } = stats.value
  const chartMoves = results.map(r => r.moves).filter(m => m !== DNF)
  const minMove = chartMoves.length ? Math.min(...chartMoves) / 100 - 1 : 0
  const maxMove = chartMoves.length ? Math.max(...chartMoves) / 100 + 1 : 1
  return {
    title: {
      text: title.value,
      textStyle: { color: chartTextColor.value },
    },
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value: any) => value ? value.toString() : '-',
    },
    toolbox: toolbox.value,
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
        markPoint: {
          data: [
            { name: 'Worst', type: 'max', itemStyle: { color: 'red' } },
            { name: 'Best', type: 'min', itemStyle: { color: 'green' } },
          ],
        },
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
  const { types, countMap, movesList } = stats.value
  return {
    title: {
      text: title.value,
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
      data: movesList.map(m => countMap[m][type] ?? 0),
    })),
  }
})
</script>

<template>
  <div v-if="stats.results.length" class="bg-white dark:bg-gray-900 shadow-sm p-4 mb-4">
    <h3 class="font-bold font-poppins text-base mb-2">
      {{ $t('profile.moveTrend.title') }}
      <span class="text-xs font-normal text-gray-500">{{ $t('profile.moveTrend.description', { total: stats.results.length }) }}</span>
    </h3>
    <div class="h-[480px]">
      <VChart :option="lineOptions" autoresize @datazoom="setDataRange" />
    </div>
    <div class="h-[350px]">
      <VChart :option="barOptions" autoresize />
    </div>
  </div>
</template>
