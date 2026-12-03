<script setup lang="ts">
import { useLeagueExpectedPoints } from '~/utils/league'

const { t } = useI18n()
const season = inject(SYMBOL_LEAGUE_SEASON)!
const { data } = useLeagueExpectedPoints(season.value.number)
const field = ref('tier')
const direction = ref<'asc' | 'desc'>('asc')
provide(SYMBOL_FIELD, field)
provide(SYMBOL_DIRECTION, direction)

const weekByCompetition = computed(() => new Map(season.value.competitions.map(c => [c.id, Number(leagueWeek(c))])))
const luckByUser = computed(() => new Map((data.value ?? []).map(row => [row.userId, row.weeks])))
const weeks = computed(() => {
  const completed = new Set<number>()
  for (const row of data.value ?? []) {
    for (const entry of row.weeks) {
      const week = weekByCompetition.value.get(entry.competitionId)
      if (week && entry.points != null)
        completed.add(week)
    }
  }
  return [...completed].sort((a, b) => a - b)
})

const rows = computed(() => {
  const players = season.value.tiers.flatMap(tier => tier.players.flatMap(({ userId, user }) => {
    const entries = luckByUser.value.get(userId)
    if (!entries || !user || !weeks.value.length)
      return []
    const byWeek = new Map(entries.map(entry => [weekByCompetition.value.get(entry.competitionId), entry]))
    const history: Record<number, { points: number, delta: number }> = {}
    let total = 0
    for (const week of weeks.value) {
      const entry = byWeek.get(week)
      if (entry?.points == null)
        continue
      const delta = entry.points - entry.expectedPoints
      total += delta
      history[week] = { points: total, delta }
    }
    return [{ user, tier, total: Object.keys(history).length ? total : undefined, history }]
  }))
  return players.sort((a, b) => {
    const sortingField = field.value
    const first = sortingField === 'tier' ? a.tier.level : getValue<number>(a, sortingField)
    const second = sortingField === 'tier' ? b.tier.level : getValue<number>(b, sortingField)
    if (first == null)
      return second == null ? 0 : 1
    if (second == null)
      return -1
    return direction.value === 'asc' ? first - second : second - first
  })
})

const luckFormat = new Intl.NumberFormat('en', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
})
function formatLuck(value?: number) {
  return value == null ? '–' : luckFormat.format(value)
}

function deltaClass(delta?: number) {
  if (delta == null)
    return 'text-gray-300'
  if (delta >= 0.005)
    return 'text-green-600'
  if (delta <= -0.005)
    return 'text-red-600'
  return 'text-gray-400'
}

useSeoMeta({
  title: `${t('league.nav.luck')} - ${season.value.title}`,
})
</script>

<template>
  <div class="px-2 overflow-x-auto w-full">
    <Heading1>
      {{ $t('league.nav.luck') }}
      <LeagueStatHelp id="league-luck-help" align="left" :text="$t('league.statistics.luckHelp')" />
    </Heading1>
    <div class="shadow-sm overflow-x-auto w-full h-screen overflow-y-auto mb-4">
      <div class="grid grid-cols-[max-content_max-content_max-content_1fr]">
        <!-- Header -->
        <div class="grid grid-cols-subgrid col-span-full bg-indigo-600 text-white sticky top-0 z-10">
          <SortingField
            class="p-2 font-semibold tracking-wide text-center content-center"
            default-direction="asc"
            name="tier"
            :label="$t('league.statistics.tier')"
          />
          <div class="border-l border-r border-indigo-400 p-2 font-medium md:sticky left-0 bg-indigo-600 content-center">
            {{ $t('league.standing.competitors') }}
          </div>
          <SortingField
            class="border-l border-indigo-400 p-2 font-medium content-center"
            name="total"
            :label="$t('league.nav.luck')"
          />
          <div v-if="weeks.length > 0" class="font-medium flex">
            <div v-for="week in weeks" :key="week" class="border-l border-indigo-400 text-center w-32">
              <div class="border-b border-indigo-400 p-2">
                W{{ week }}
              </div>
              <div class="flex">
                <SortingField
                  class="border-indigo-400 py-2 text-xs whitespace-nowrap w-16"
                  :name="`history.${week}.points`"
                  :label="$t('league.nav.luck')"
                />
                <SortingField
                  class="border-l border-indigo-400 p-2 text-sm w-16"
                  :name="`history.${week}.delta`"
                  label="+/-"
                />
              </div>
            </div>
          </div>
        </div>
        <!-- Body -->
        <div
          v-for="row in rows"
          :key="row.user.id"
          class="grid grid-cols-subgrid col-span-full hover:bg-gray-100 transition-colors"
        >
          <div class="border-t border-gray-200 content-center text-center px-2" :class="tierBackgrounds[row.tier.level]">
            {{ row.tier.name }}
          </div>
          <UserAvatarName :user="row.user" class="p-2 border-l border-r border-gray-200 bg-gray-50 md:sticky left-0" />
          <div class="p-2 border-l border-gray-200 text-center font-mono font-bold content-center">
            {{ formatLuck(row.total) }}
          </div>
          <div v-if="weeks.length > 0" class="text-center font-mono flex">
            <template v-for="week in weeks" :key="week">
              <div class="w-16 border-l border-gray-200 p-2 text-sm">
                {{ formatLuck(row.history[week]?.points) }}
              </div>
              <div
                class="w-16 border-l border-gray-200 p-2 text-xs font-semibold"
                :class="deltaClass(row.history[week]?.delta)"
              >
                {{ formatLuck(row.history[week]?.delta) }}
              </div>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
