<script setup lang="ts">
interface Highlight {
  id: number
  moves: number
  likes: number
  createdAt: string
  competition: Competition
  scramble: { number: number, roundNumber?: number }
}

interface AnnualSummary {
  year: number
  years: number[]
  total: number
  competitions: number
  byType: { type: CompetitionType, count: number }[]
  activeDays: number
  longestStreak: { days: number, start: string, end: string } | null
  busiestDay: { date: string, count: number } | null
  busiestWeek: { start: string, count: number } | null
  busiestMonth: { month: number, count: number } | null
  favoriteWeekday: { weekday: number, count: number } | null
  nightOwl: number
  firstSubmissionAt: string | null
  lastSubmissionAt: string | null
  days: Record<string, number>
  months: number[]
  weekdays: number[]
  hours: number[]
  attendance: { type: CompetitionType, joined: number, total: number }[]
  moves: {
    count: number
    dnf: number
    mean: number | null
    mostCommon: { moves: number, count: number } | null
    distribution: { moves: number, count: number }[]
    allTimeBest: number | null
  }
  best: Highlight | null
  worst: Highlight | null
  mostLiked: Highlight | null
  likes: number
  comments: number
  previous: { total: number, mean: number | null }
}

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const dayjs = useDayjs()
const { format, timezone, timezoneLabel } = useDateTime()
const user = inject(SYMBOL_USER)!
const colorMode = useColorMode()
const textColor = computed(() => colorMode.value === 'dark' ? '#d1d5db' : '#333')
const axisColor = computed(() => colorMode.value === 'dark' ? '#4b5563' : '#ccc')

const year = computed(() => route.query.year ? Number(route.query.year) : undefined)
const { data: summary, status } = await useApi<AnnualSummary>(`/profile/${route.params.id}/annual`, {
  params: computed(() => ({ tz: timezone.value, ...(year.value ? { year: year.value } : {}) })),
  // The browser timezone is unknown during SSR.
  server: false,
})

function selectYear(y: number) {
  router.replace({ query: { ...route.query, year: String(y) } })
}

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
const typeLabel = (type: CompetitionType) => t(`profile.annual.types.${TYPE_LABELS[type] ?? 'other'}`)
const weekdayLabel = (i: number) => t(`profile.annual.weekdays.${i}`)
const shortDate = (date: string) => dayjs(date).format('MM-DD')

function delta(current: number, previous: number) {
  const d = current - previous
  return d > 0 ? `+${d}` : String(d)
}

const cards = computed(() => {
  const s = summary.value
  if (!s)
    return []
  const m = s.moves
  return [
    { key: 'total', label: t('profile.annual.total'), value: s.total, hint: s.previous.total ? t('profile.annual.vsLastYear', { delta: delta(s.total, s.previous.total) }) : '' },
    { key: 'competitions', label: t('profile.annual.competitions'), value: s.competitions },
    { key: 'activeDays', label: t('profile.annual.activeDays'), value: s.activeDays },
    { key: 'streak', label: t('profile.annual.longestStreak'), value: s.longestStreak?.days ?? 0, hint: s.longestStreak && s.longestStreak.days > 1 ? `${shortDate(s.longestStreak.start)} ~ ${shortDate(s.longestStreak.end)}` : '' },
    {
      key: 'mean',
      label: t('profile.annual.mean'),
      value: m.mean === null ? '-' : formatResult(m.mean, 2),
      hint: m.mean !== null && s.previous.mean !== null
        ? t('profile.annual.vsLastYear', { delta: `${m.mean <= s.previous.mean ? '' : '+'}${((m.mean - s.previous.mean) / 100).toFixed(2)}` })
        : '',
    },
    { key: 'best', label: t('profile.annual.best'), value: s.best ? formatResult(s.best.moves) : '-', hint: s.best && s.best.moves === m.allTimeBest ? t('profile.annual.allTimeBest') : '' },
    { key: 'worst', label: t('profile.annual.worst'), value: s.worst ? formatResult(s.worst.moves) : '-' },
    { key: 'dnf', label: 'DNF', value: m.dnf, hint: m.count ? `${Math.round(m.dnf / m.count * 100)}%` : '' },
    { key: 'likes', label: t('profile.annual.likes'), value: s.likes },
    { key: 'comments', label: t('profile.annual.comments'), value: s.comments },
  ]
})

const facts = computed(() => {
  const s = summary.value
  if (!s?.total)
    return []
  const list: { key: string, text: string }[] = []
  if (s.busiestDay)
    list.push({ key: 'day', text: t('profile.annual.busiestDay', { date: s.busiestDay.date, count: s.busiestDay.count }) })
  if (s.busiestWeek)
    list.push({ key: 'week', text: t('profile.annual.busiestWeek', { date: s.busiestWeek.start, count: s.busiestWeek.count }) })
  if (s.busiestMonth)
    list.push({ key: 'month', text: t('profile.annual.busiestMonth', { month: s.busiestMonth.month, count: s.busiestMonth.count }) })
  if (s.favoriteWeekday)
    list.push({ key: 'weekday', text: t('profile.annual.favoriteWeekday', { weekday: weekdayLabel(s.favoriteWeekday.weekday), count: s.favoriteWeekday.count }) })
  if (s.moves.mostCommon)
    list.push({ key: 'common', text: t('profile.annual.mostCommon', { moves: formatResult(s.moves.mostCommon.moves), count: s.moves.mostCommon.count }) })
  for (const a of s.attendance) {
    if (a.total)
      list.push({ key: `attendance-${a.type}`, text: t('profile.annual.attendance', { type: typeLabel(a.type), joined: a.joined, total: a.total }) })
  }
  if (s.nightOwl)
    list.push({ key: 'night', text: t('profile.annual.nightOwl', { count: s.nightOwl }) })
  if (s.firstSubmissionAt)
    list.push({ key: 'first', text: t('profile.annual.first', { date: format(s.firstSubmissionAt) }) })
  if (s.lastSubmissionAt)
    list.push({ key: 'last', text: t('profile.annual.last', { date: format(s.lastSubmissionAt) }) })
  return list
})

const highlights = computed(() => {
  const s = summary.value
  if (!s)
    return []
  return ([
    ['best', s.best],
    ['worst', s.worst],
    ['mostLiked', s.mostLiked],
  ] as const).filter(([, h]) => h).map(([key, h]) => ({ key, label: t(`profile.annual.${key}`), h: h! }))
})

const calendarOption = computed<ECOption>(() => {
  const s = summary.value!
  const max = Math.max(1, ...Object.values(s.days))
  return {
    tooltip: { formatter: (p: any) => `${p.value[0]}: ${p.value[1]}` },
    visualMap: {
      min: 0,
      max,
      show: false,
      inRange: { color: colorMode.value === 'dark' ? ['#312e81', '#a5b4fc'] : ['#e0e7ff', '#4338ca'] },
    },
    calendar: {
      range: String(s.year),
      cellSize: ['auto', 18],
      left: 40,
      right: 10,
      top: 24,
      dayLabel: { firstDay: 1, color: textColor.value, fontSize: 10, nameMap: Array.from({ length: 7 }, (_, i) => weekdayLabel((i + 6) % 7)) },
      monthLabel: { color: textColor.value, nameMap: locale.value.startsWith('zh') ? 'ZH' : 'EN' },
      yearLabel: { show: false },
      itemStyle: { color: 'transparent', borderColor: axisColor.value },
      splitLine: { lineStyle: { color: axisColor.value } },
    },
    series: [{ type: 'heatmap', coordinateSystem: 'calendar', data: Object.entries(s.days) }],
  }
})

function barOption(labels: string[], values: number[], name: string): ECOption {
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 10, right: 10, top: 30, bottom: 10, containLabel: true },
    title: { text: name, textStyle: { color: textColor.value, fontSize: 14 } },
    xAxis: {
      type: 'category',
      data: labels,
      axisLabel: { color: textColor.value },
      axisLine: { lineStyle: { color: axisColor.value } },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: textColor.value },
      splitLine: { lineStyle: { color: axisColor.value } },
    },
    series: [{ type: 'bar', name, data: values, itemStyle: { color: '#6366f1' } }],
  }
}
const monthOption = computed(() => barOption(
  Array.from({ length: 12 }, (_, i) => String(i + 1)),
  summary.value!.months,
  t('profile.annual.byMonth'),
))
const hourOption = computed(() => barOption(
  Array.from({ length: 24 }, (_, i) => String(i)),
  summary.value!.hours,
  `${t('profile.annual.byHour')} (${timezoneLabel.value})`,
))
const movesOption = computed(() => barOption(
  summary.value!.moves.distribution.map(d => formatResult(d.moves)),
  summary.value!.moves.distribution.map(d => d.count),
  t('profile.annual.distribution'),
))

const range = computed(() => summary.value && { startDate: `${summary.value.year}-01-01`, endDate: `${summary.value.year}-12-31` })

useSeoMeta({ title: () => `${user.value.name} - ${t('profile.annual.title')} ${summary.value?.year ?? ''}` })
</script>

<template>
  <div v-if="summary" class="mt-4 space-y-4">
    <div class="flex flex-wrap items-center gap-2">
      <h3 class="font-bold font-poppins text-xl mr-2">
        {{ $t('profile.annual.heading', { year: summary.year }) }}
      </h3>
      <button
        v-for="y in summary.years"
        :key="y"
        class="px-2 py-1 text-sm transition-colors"
        :class="y === summary.year ? 'bg-indigo-500 text-white' : 'bg-gray-100 hover:bg-indigo-100 dark:bg-gray-800 dark:hover:bg-indigo-900'"
        :disabled="status === 'pending'"
        @click="selectYear(y)"
      >
        {{ y }}
      </button>
      <Icon v-if="status === 'pending'" name="heroicons:arrow-path" size="16" class="animate-spin text-gray-400" />
    </div>

    <div v-if="!summary.total" class="text-gray-500">
      {{ $t('profile.annual.empty') }}
    </div>
    <template v-else>
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
        <div v-for="c in cards" :key="c.key" class="bg-white dark:bg-gray-900 shadow-sm p-3">
          <div class="text-xs text-gray-500">
            {{ c.label }}
          </div>
          <div class="text-2xl font-bold font-poppins">
            {{ c.value }}
          </div>
          <div v-if="c.hint" class="text-xs text-gray-400">
            {{ c.hint }}
          </div>
        </div>
      </div>

      <div class="bg-white dark:bg-gray-900 shadow-sm p-4 overflow-x-auto">
        <div class="h-[180px] min-w-[600px]">
          <VChart :option="calendarOption" autoresize />
        </div>
        <div class="flex flex-wrap gap-1 mt-2 text-xs">
          <span v-for="b in summary.byType" :key="b.type" class="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-800">
            {{ typeLabel(b.type) }} <span class="text-gray-400">{{ b.count }}</span>
          </span>
        </div>
      </div>

      <div class="grid md:grid-cols-2 gap-4">
        <ul class="bg-white dark:bg-gray-900 shadow-sm p-4 space-y-1 text-sm list-disc list-inside">
          <li v-for="f in facts" :key="f.key">
            {{ f.text }}
          </li>
        </ul>
        <div v-if="highlights.length" class="bg-white dark:bg-gray-900 shadow-sm p-4 space-y-2 text-sm">
          <div v-for="{ key, label, h } in highlights" :key="key" class="flex items-baseline gap-2">
            <span class="w-20 shrink-0 text-gray-500">{{ label }}</span>
            <span class="font-bold font-mono">{{ formatResult(h.moves) }}</span>
            <CompetitionName :competition="h.competition" :scramble="h.scramble" class="text-xs" />
            <span v-if="key === 'mostLiked'" class="text-xs text-gray-400">
              <Icon name="heroicons:heart-solid" size="12" /> {{ h.likes }}
            </span>
          </div>
        </div>
      </div>

      <div class="grid md:grid-cols-2 gap-4">
        <div class="bg-white dark:bg-gray-900 shadow-sm p-2 h-[240px]">
          <VChart :option="monthOption" autoresize />
        </div>
        <div class="bg-white dark:bg-gray-900 shadow-sm p-2 h-[240px]">
          <VChart :option="hourOption" autoresize />
        </div>
      </div>
      <div v-if="summary.moves.distribution.length" class="bg-white dark:bg-gray-900 shadow-sm p-2 h-[260px]">
        <VChart :option="movesOption" autoresize />
      </div>

      <ProfileSolutionStats :key="summary.year" :user="user" :start-date="range!.startDate" :end-date="range!.endDate" />
    </template>
  </div>
  <div v-else class="text-center py-8 text-gray-500">
    <Icon name="heroicons:arrow-path" size="24" class="animate-spin" />
  </div>
</template>
