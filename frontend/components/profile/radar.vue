<script setup lang="ts">
type RadarAxis = 'mean' | 'stdev' | 'drGap' | 'afterDrGap' | 'niss' | 'trigger'

interface RadarUser {
  id: number
  name: string
  wcaId: string
  count: number
  overallMean: number | null
  values: Record<RadarAxis, number | null>
  samples: Record<RadarAxis, number>
  triggerTopShare: number | null
  /** Percentile among the pool, 100 for the best. */
  scores: Record<RadarAxis, number | null>
}

interface RadarData {
  maxMoves: number
  minCount: number
  showCount: number
  users: RadarUser[]
}

const props = defineProps<{
  user: User
  maxMoves?: number
}>()

const AXES: RadarAxis[] = ['mean', 'drGap', 'afterDrGap', 'stdev', 'niss', 'trigger']
const GAP_AXES: RadarAxis[] = ['drGap', 'afterDrGap']
const PERCENT_AXES: RadarAxis[] = ['niss']
const MAX_COMPARED = 3
const COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ef4444']

const { t } = useI18n()
const { data } = await useApi<RadarData>('/analysis/radar', {
  params: computed(() => ({ userId: props.user.id, maxMoves: props.maxMoves })),
  lazy: true,
  server: false,
})

const self = computed(() => data.value?.users.find(u => u.id === props.user.id))
const compared = ref<RadarUser[]>([])
const query = ref('')
const candidates = computed(() =>
  (data.value?.users ?? [])
    .filter(u => u.id !== props.user.id && !compared.value.some(c => c.id === u.id))
    .sort((a, b) => b.count - a.count),
)
const focused = ref(false)
const matches = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q)
    return []
  return candidates.value
    .filter(u => u.name.toLowerCase().includes(q) || u.wcaId?.toLowerCase().includes(q))
    .slice(0, 10)
})
function addCompared(u: RadarUser | undefined) {
  if (!u || compared.value.length >= MAX_COMPARED)
    return
  compared.value.push(u)
  query.value = ''
}
function removeCompared(id: number) {
  compared.value = compared.value.filter(u => u.id !== id)
}

function percent(value: number) {
  return `${(value * 100).toFixed(1)}%`
}
function format(axis: RadarAxis, value: number | null) {
  if (value === null)
    return '-'
  if (axis === 'trigger')
    return t('profile.radar.triggerKinds', { kinds: value })
  if (GAP_AXES.includes(axis))
    return `${value > 0 ? '+' : ''}${value.toFixed(2)}`
  if (axis === 'stdev')
    return `±${value.toFixed(2)}`
  return PERCENT_AXES.includes(axis) ? percent(value) : value.toFixed(2)
}
function detail(u: RadarUser, axis: RadarAxis) {
  if (axis !== 'trigger' || !u.samples.trigger)
    return ''
  return t('profile.radar.triggerDetail', {
    count: u.samples.trigger,
    top: u.triggerTopShare === null ? '-' : percent(u.triggerTopShare),
  })
}

const shown = computed(() => (self.value ? [self.value, ...compared.value] : []))
const option = computed(() => ({
  color: COLORS,
  legend: { bottom: 0, data: shown.value.map(u => u.name) },
  tooltip: {
    trigger: 'item',
    formatter: ({ dataIndex }: { dataIndex: number }) => {
      const u = shown.value[dataIndex]
      if (!u)
        return ''
      const lines = AXES.map((axis) => {
        const few = u.samples[axis] < data.value!.minCount ? ` (${t('profile.radar.count', { count: u.samples[axis] })})` : ''
        const score = u.scores[axis] === null ? '' : ` · P${u.scores[axis]}`
        const extra = detail(u, axis)
        return `${t(`profile.radar.axes.${axis}`)}: ${format(axis, u.values[axis])}${score}${few}${extra && `<br>&nbsp;&nbsp;${extra}`}`
      })
      return [`<b>${u.name}</b> (${t('profile.radar.count', { count: u.count })})`, ...lines].join('<br>')
    },
  },
  radar: {
    indicator: AXES.map(axis => ({ name: t(`profile.radar.axes.${axis}`), max: 100 })),
    radius: '65%',
    axisName: { color: '#9ca3af' },
    splitArea: { show: false },
    splitLine: { lineStyle: { color: '#9ca3af55' } },
    axisLine: { lineStyle: { color: '#9ca3af55' } },
  },
  series: [{
    type: 'radar',
    data: shown.value.map((u, i) => ({
      name: u.name,
      value: AXES.map(axis => u.scores[axis] ?? 0),
      areaStyle: { opacity: i === 0 ? 0.3 : 0.1 },
    })),
  }],
}))
</script>

<template>
  <div v-if="self" class="bg-white dark:bg-gray-900 shadow-sm p-4 mb-4 text-xs space-y-2">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h3 class="font-bold font-poppins text-base">
        {{ $t('profile.radar.title') }}
      </h3>
      <span class="text-gray-500">
        {{ $t('profile.radar.description', { maxMoves: data!.maxMoves, minCount: data!.minCount }) }}
      </span>
    </div>
    <div v-if="self.count < data!.showCount" class="text-gray-500">
      {{ $t('profile.radar.tooFew', { count: self.count, showCount: data!.showCount }) }}
    </div>
    <div v-else-if="self.overallMean === null || self.overallMean > data!.maxMoves" class="text-gray-500">
      {{ $t('profile.radar.aboveMax', { mean: self.overallMean?.toFixed(2) ?? '-', maxMoves: data!.maxMoves }) }}
    </div>
    <div v-else-if="self.count < data!.minCount" class="text-gray-500">
      {{ $t('profile.radar.notEnough', { count: self.count, minCount: data!.minCount }) }}
    </div>
    <template v-if="self.count >= data!.showCount">
      <div class="h-[360px]">
        <VChart :option="option" autoresize />
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left whitespace-nowrap">
          <thead class="text-gray-500">
            <tr class="border-b border-gray-100 dark:border-gray-800">
              <th class="py-1 pr-4 font-normal" />
              <th v-for="axis in AXES" :key="axis" class="py-1 pr-4 font-normal">
                {{ $t(`profile.radar.axes.${axis}`) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(u, i) in shown" :key="u.id" class="border-b border-gray-100 dark:border-gray-800">
              <td class="py-1 pr-4">
                <span class="inline-block w-2 h-2 mr-1 rounded-full" :style="{ backgroundColor: COLORS[i] }" />
                {{ u.name }}
              </td>
              <td v-for="axis in AXES" :key="axis" class="py-1 pr-4 align-top">
                <span class="font-medium text-sm">{{ format(axis, u.values[axis]) }}</span>
                <span v-if="u.scores[axis] !== null" class="ml-1 text-gray-400">P{{ u.scores[axis] }}</span>
                <div v-if="detail(u, axis)" class="text-gray-500">
                  {{ detail(u, axis) }}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div class="relative">
          <input
            v-model="query"
            :placeholder="$t('profile.radar.compare')"
            :disabled="compared.length >= MAX_COMPARED"
            class="block w-60 shadow-sm border-gray-300 text-xs py-1 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50 disabled:cursor-not-allowed disabled:opacity-60"
            @focus="focused = true"
            @blur="focused = false"
            @keydown.enter.prevent="addCompared(matches[0])"
          >
          <ul
            v-if="focused && matches.length"
            class="absolute z-10 left-0 top-full mt-1 w-80 max-h-60 overflow-y-auto bg-white dark:bg-gray-800 shadow-lg py-1"
          >
            <li
              v-for="u in matches"
              :key="u.id"
              class="flex items-center gap-2 px-2 py-1.5 cursor-pointer whitespace-nowrap hover:bg-indigo-50 dark:hover:bg-gray-700"
              @mousedown.prevent="addCompared(u)"
            >
              <span class="flex-1 min-w-0 truncate">{{ u.name }}</span>
              <span v-if="u.wcaId" class="shrink-0 text-gray-400 font-mono">{{ u.wcaId }}</span>
              <span class="shrink-0 min-w-16 text-right text-gray-400">{{ $t('profile.radar.count', { count: u.count }) }}</span>
            </li>
          </ul>
        </div>
        <span
          v-for="(u, i) in compared"
          :key="u.id"
          class="inline-flex items-center gap-1 px-1.5 py-0.5 bg-gray-100 dark:bg-gray-800"
        >
          <span class="inline-block w-2 h-2 rounded-full" :style="{ backgroundColor: COLORS[i + 1] }" />
          {{ u.name }}
          <button class="inline-flex items-center text-gray-400 hover:text-gray-600" @click="removeCompared(u.id)">
            <Icon name="heroicons:x-mark" class="block" />
          </button>
        </span>
        <span v-if="compared.length >= MAX_COMPARED" class="text-gray-500">
          {{ $t('profile.radar.compareFull', { max: MAX_COMPARED }) }}
        </span>
      </div>
    </template>
  </div>
</template>
