<script setup lang="ts">
import type { PrinterImport, PrinterImportFailure, PrinterImportRequest } from '~/utils/printer/source'
import { COMPETITION_TIMEZONE } from '~/composables/datetime'
import { isHiddenPrinterCompetition, printerWeekPath } from '~/utils/printer/source'

const props = defineProps<{
  importing?: PrinterImport['kind']
  errors: PrinterImportFailure[]
  initialRequest?: PrinterImport
  currentEventPath?: string
}>()

const emit = defineEmits<{
  load: [requests: PrinterImportRequest[]]
}>()

const sources = usePrinterSources()
const user = useUser()
const i18n = useI18n()
const { t } = i18n
const modes = [
  { id: 'link', icon: 'mdi:link-variant' },
  { id: 'practice', icon: 'mdi:book-open-outline' },
  { id: 'league', icon: 'mdi:trophy-outline' },
  { id: 'daily', icon: 'mdi:calendar-today' },
  { id: 'weekly', icon: 'mdi:calendar-week' },
  { id: 'endless', icon: 'mdi:stairs-up' },
  { id: 'random', icon: 'mdi:shuffle-variant' },
] as const
type Mode = typeof modes[number]['id']

const mode = ref<Mode>('link')
const links = ref([''])
const linkInputs = useTemplateRef<HTMLInputElement[]>('linkInputs')
const linkedRequest = shallowRef<PrinterImport>()
watch(() => props.initialRequest, (request) => {
  mode.value = 'link'
  links.value = [request?.kind === 'link' ? request.url : '']
  linkedRequest.value = request
}, { immediate: true })

async function addLink() {
  links.value.push('')
  await nextTick()
  linkInputs.value?.at(-1)?.focus()
}

const ownerInput = ref('')
const lookedUpOwner = ref('')
const practicePath = ref('')
const ownId = computed(() => user.signedIn && user.id ? String(user.id) : '')
const practiceOwner = computed(() => mode.value === 'practice' ? (lookedUpOwner.value || ownId.value || undefined) : undefined)
const { items: practices, loading: practicesLoading, error: practicesError, retry: retryPractices } = usePrinterCatalog(practiceOwner, sources.practices)
const practiceChoice = computed(() => practices.value.find(item => competitionPath(item) === practicePath.value) ?? practices.value[0])
function selectOwner(owner: string) {
  practicePath.value = ''
  if (owner && owner === lookedUpOwner.value)
    retryPractices()
  else
    lookedUpOwner.value = owner
}

const leagueKey = computed(() => mode.value === 'league' ? true : undefined)
const { items: leagueSeasons, loading: seasonsLoading, error: seasonsError, retry: retrySeasons } = usePrinterCatalog(leagueKey, (_, signal) => sources.seasons(signal))
const seasonNumber = ref<number>()
const season = computed(() => leagueSeasons.value.find(item => item.number === seasonNumber.value)
  ?? leagueSeasons.value.find(item => item.status === LeagueSeasonStatus.ON_GOING)
  ?? leagueSeasons.value[0])
const { items: weeks, loading: weeksLoading, error: weeksError, retry: retryWeeks } = usePrinterCatalog(computed(() => season.value?.number), sources.leagueWeeks)
const weekPath = ref('')
const week = computed(() => weeks.value.find(item => competitionPath(item) === weekPath.value)
  ?? weeks.value.find(item => item.status === CompetitionStatus.ON_GOING)
  ?? weeks.value.findLast(item => item.status === CompetitionStatus.ENDED)
  ?? weeks.value[0])

const endlessKey = computed(() => mode.value === 'endless' ? true : undefined)
const { items: endlessSeasons, loading: endlessLoading, error: endlessError, retry: retryEndless } = usePrinterCatalog(endlessKey, (_, signal) => sources.endlessSeasons(signal))
const endlessAlias = ref('')
const endless = computed(() => endlessSeasons.value.find(item => item.alias === endlessAlias.value)
  ?? endlessSeasons.value.find(item => !isHiddenPrinterCompetition(item)))
const levelKey = computed(() => endless.value ? { alias: endless.value.alias, signedIn: user.signedIn, userId: user.id } : undefined)
const { items: levels, loading: levelsLoading, error: levelsError, retry: retryLevels } = usePrinterCatalog(levelKey, (choice, signal) => sources.endlessLevels(choice.alias, signal))
const levelNumber = ref<number>()
const level = computed(() => levels.value.find(item => item.level === levelNumber.value && !item.locked)
  ?? levels.value.findLast(item => !item.locked))

const now = useDayjs()().tz(COMPETITION_TIMEZONE).locale('en')
const monday = now.subtract((now.day() + 6) % 7, 'day')
const currentDay = ref(now.format('YYYY-MM-DD'))
const currentWeek = ref(monday.week())
const currentYear = ref(monday.month() === 11 && currentWeek.value === 1 ? monday.year() + 1 : monday.year())
const day = ref(currentDay.value)
const weekNumber = ref(currentWeek.value)
const year = ref(currentYear.value)
const isCurrentDay = computed(() => day.value === currentDay.value)
const isCurrentWeek = computed(() => year.value === currentYear.value && weekNumber.value === currentWeek.value)
const currentEvents = {
  daily: { kind: 'ongoing', event: 'daily' },
  weekly: { kind: 'ongoing', event: 'weekly' },
} as const

function resetWeek() {
  year.value = currentYear.value
  weekNumber.value = currentWeek.value
}

const request = computed<PrinterImport | undefined>(() => {
  let url: string | undefined
  switch (mode.value) {
    case 'link':
      if (linkedRequest.value)
        return linkedRequest.value
      url = links.value[0].trim()
      break
    case 'practice':
      url = practiceChoice.value && competitionPath(practiceChoice.value)
      break
    case 'league':
      url = week.value && competitionPath(week.value)
      break
    case 'daily':
      if (isCurrentDay.value)
        return currentEvents.daily
      if (day.value)
        url = `/daily/${day.value}`
      break
    case 'weekly':
      if (isCurrentWeek.value)
        return currentEvents.weekly
      if (Number.isInteger(year.value) && year.value >= 1 && year.value <= 9999
        && Number.isInteger(weekNumber.value) && weekNumber.value >= 1 && weekNumber.value <= 53) {
        url = printerWeekPath(year.value, weekNumber.value)
      }
      break
    case 'endless':
      if (endless.value && level.value)
        url = competitionPath(endless.value, { number: level.value.level })
      break
    case 'random':
      return { kind: 'random' }
  }
  return url ? { kind: 'link', url } : undefined
})

const requests = computed<PrinterImportRequest[]>((previous) => {
  const entries: PrinterImportRequest[] = request.value ? [{ row: 0, request: request.value }] : []
  if (mode.value === 'link') {
    links.value.forEach((link, row) => {
      const url = link.trim()
      if (row && url)
        entries.push({ row, request: { kind: 'link', url } })
    })
  }
  // Adding an empty input should keep the currently loaded scrambles.
  return previous && JSON.stringify(previous) === JSON.stringify(entries) ? previous : entries
})

watch(() => props.currentEventPath, (path) => {
  if (!path)
    return

  const [, event, alias] = path.split('/')
  if (event === 'daily' && request.value === currentEvents.daily) {
    currentDay.value = alias
    day.value = alias
  }
  else if (event === 'weekly' && request.value === currentEvents.weekly) {
    const [eventYear, eventWeek] = alias.split('-').map(Number)
    currentYear.value = eventYear
    currentWeek.value = eventWeek
    resetWeek()
  }
})

onMounted(() => {
  watch(requests, (next, _, onCleanup) => {
    const editingLink = mode.value === 'link' && (!linkedRequest.value || next.some(entry => entry.row > 0))
    const editingDate = (mode.value === 'daily' || mode.value === 'weekly') && request.value?.kind === 'link'
    if (next.length && (editingLink || editingDate)) {
      emit('load', [])
      const timer = window.setTimeout(() => emit('load', next), 300)
      onCleanup(() => window.clearTimeout(timer))
    }
    else {
      emit('load', next)
    }
  }, { immediate: true, flush: 'post' })
})
</script>

<template>
  <section aria-labelledby="printer-source-title" class="min-w-0 bg-white p-3 sm:p-4 shadow-sm border-t-2 border-indigo-400">
    <h2 id="printer-source-title" class="font-semibold mb-3">
      {{ $t('tools.printer.source') }}
    </h2>
    <div role="radiogroup" aria-labelledby="printer-source-title" class="flex flex-wrap gap-1.5 mb-4">
      <label
        v-for="option in modes"
        :key="option.id"
        class="source-mode"
      >
        <input v-model="mode" class="sr-only" type="radio" name="printer-source" :value="option.id">
        <Icon :name="option.icon" aria-hidden="true" />
        {{ t(`tools.printer.mode.${option.id}`) }}
      </label>
    </div>

    <div v-if="mode === 'link'" class="space-y-2">
      <div v-for="(_, row) in links" :key="row" class="source-form">
        <label class="field grow">
          <span :class="{ 'sr-only': row > 0 }">
            {{ row ? $t('tools.printer.linkNumber', { number: row + 1 }) : $t('tools.printer.link') }}
          </span>
          <input
            ref="linkInputs"
            v-model="links[row]"
            inputmode="url"
            autocomplete="off"
            spellcheck="false"
            placeholder="https://333.fm/practice/2008DONG06/14"
            @input="row === 0 && (linkedRequest = undefined)"
          >
        </label>
        <button
          v-if="row === links.length - 1"
          type="button"
          class="secondary justify-center"
          :aria-label="$t('tools.printer.addLink')"
          :title="$t('tools.printer.addLink')"
          @click="addLink"
        >
          <Icon name="mdi:plus" class="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div v-else-if="mode === 'practice'" class="space-y-3">
      <form class="source-form" @submit.prevent="selectOwner(ownerInput.trim().toUpperCase())">
        <label class="field grow">
          {{ $t('tools.printer.userId') }}
          <input v-model="ownerInput" required autocomplete="off" spellcheck="false" placeholder="2008DONG06">
        </label>
        <button type="submit" class="secondary" :disabled="practicesLoading">
          {{ $t('tools.printer.findPractices') }}
        </button>
        <button
          v-if="ownId && lookedUpOwner"
          type="button"
          class="secondary"
          @click="ownerInput = ''; selectOwner('')"
        >
          {{ $t('tools.printer.myPractices') }}
        </button>
      </form>
      <p v-if="!user.signedIn && !lookedUpOwner" class="text-sm text-gray-600">
        <NuxtLink to="/sign-in" class="text-indigo-700 underline dark:text-indigo-300">
          {{ $t('tools.printer.signInForPractices') }}
        </NuxtLink>
      </p>
      <PrinterCatalogNotice
        v-if="practiceOwner || user.signedIn"
        :loading="practicesLoading || (!practiceOwner && user.signedIn)"
        :error="practicesError"
        :empty="!practices.length"
        @retry="retryPractices"
      />
      <div v-if="practiceChoice" class="source-form">
        <label class="field grow">
          {{ $t(!lookedUpOwner ? 'tools.printer.myPractices' : 'tools.printer.choosePractice') }}
          <select :value="competitionPath(practiceChoice)" @change="practicePath = ($event.target as HTMLSelectElement).value">
            <option v-for="item in practices" :key="item.id" :value="competitionPath(item)">
              {{ item.name }}
            </option>
          </select>
        </label>
      </div>
    </div>

    <div v-else-if="mode === 'league'" class="space-y-3">
      <PrinterCatalogNotice :loading="seasonsLoading" :error="seasonsError" :empty="!leagueSeasons.length" @retry="retrySeasons" />
      <div v-if="season" class="source-form">
        <label class="field">
          {{ $t('tools.printer.season') }}
          <select :value="season.number" @change="seasonNumber = Number(($event.target as HTMLSelectElement).value); weekPath = ''">
            <option v-for="item in leagueSeasons" :key="item.number" :value="item.number">
              {{ item.title }}
            </option>
          </select>
        </label>
        <label v-if="week" class="field grow">
          {{ $t('tools.printer.week') }}
          <select :value="competitionPath(week)" @change="weekPath = ($event.target as HTMLSelectElement).value">
            <option v-for="item in weeks" :key="item.id" :value="competitionPath(item)">
              {{ item.status === CompetitionStatus.NOT_STARTED ? t('tools.printer.upcoming', { name: item.name }) : item.name }}
            </option>
          </select>
        </label>
      </div>
      <PrinterCatalogNotice v-if="season" :loading="weeksLoading" :error="weeksError" :empty="!weeks.length" @retry="retryWeeks" />
    </div>

    <div v-else-if="mode === 'daily' || mode === 'weekly'" class="source-form">
      <label v-if="mode === 'daily'" class="field">
        {{ $t('tools.printer.day') }}
        <input v-model="day" type="date" min="0001-01-01" max="9999-12-31">
      </label>
      <template v-else>
        <label class="field">
          {{ $t('tools.printer.year') }}
          <input
            v-model.number="year"
            class="w-28"
            type="number"
            min="1"
            max="9999"
          >
        </label>
        <label class="field">
          {{ $t('tools.printer.weekNumber') }}
          <input
            v-model.number="weekNumber"
            class="w-24"
            type="number"
            min="1"
            max="53"
          >
        </label>
      </template>
      <button v-if="mode === 'daily' && !isCurrentDay" type="button" class="secondary" @click="day = currentDay">
        {{ $t('tools.printer.currentDay') }}
      </button>
      <button v-if="mode === 'weekly' && !isCurrentWeek" type="button" class="secondary" @click="resetWeek">
        {{ $t('tools.printer.currentWeek') }}
      </button>
    </div>

    <div v-else-if="mode === 'endless'" class="space-y-3">
      <PrinterCatalogNotice :loading="endlessLoading" :error="endlessError" :empty="!endlessSeasons.length" @retry="retryEndless" />
      <div v-if="endlessSeasons.length" class="source-form">
        <label class="field grow">
          {{ $t('tools.printer.season') }}
          <select
            :value="endless?.alias"
            :disabled="!endless"
            @change="endlessAlias = ($event.target as HTMLSelectElement).value; levelNumber = undefined"
          >
            <option v-for="item in endlessSeasons" :key="item.alias" :value="item.alias" :disabled="isHiddenPrinterCompetition(item)">
              {{ isHiddenPrinterCompetition(item) ? t('tools.printer.hiddenSeason', { name: item.name }) : item.name }}
            </option>
          </select>
        </label>
        <label v-if="level" class="field">
          {{ $t('endless.stats.level') }}
          <select :value="level.level" @change="levelNumber = Number(($event.target as HTMLSelectElement).value)">
            <option v-for="item in levels" :key="item.level" :value="item.level" :disabled="item.locked">
              {{ item.locked ? t('tools.printer.levelLocked', { name: t('endless.level', { level: item.level }) }) : t('endless.level', { level: item.level }) }}
            </option>
          </select>
        </label>
      </div>
      <PrinterCatalogNotice v-if="endless" :loading="levelsLoading" :error="levelsError" :empty="!levels.length" @retry="retryLevels" />
      <p v-else-if="endlessSeasons.length" role="status" class="text-sm text-gray-600">
        {{ $t('tools.printer.error.hidden') }}
      </p>
    </div>

    <div v-else class="source-form sm:items-center">
      <p class="text-sm text-gray-600">
        {{ $t('tools.printer.randomHelp') }}
      </p>
      <button type="button" :disabled="!!importing" class="primary" @click="emit('load', requests)">
        <Icon name="mdi:shuffle-variant" aria-hidden="true" />
        {{ $t('tools.printer.generate') }}
      </button>
    </div>

    <p v-if="importing" role="status" class="mt-3 text-sm text-gray-600 flex items-center gap-2">
      <Spinner class="size-4 border-2" />
      {{ $t(importing === 'random' ? 'tools.printer.generating' : 'tools.printer.loadingScrambles') }}
    </p>
    <div v-else-if="errors.length" class="mt-3 space-y-1">
      <p v-for="{ row, code } in errors" :key="row" role="alert" class="text-sm text-red-600 dark:text-red-400">
        <span v-if="mode === 'link' && links.length > 1" class="font-medium">
          {{ $t('tools.printer.linkNumber', { number: row + 1 }) }} ·
        </span>
        {{ t(`tools.printer.error.${code}`) }}
      </p>
      <button v-if="errors.some(({ code }) => code === 'network')" type="button" class="text-sm text-indigo-700 underline dark:text-indigo-300" @click="emit('load', requests)">
        {{ $t('tools.printer.retry') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
@reference "~/assets/css/tailwind.css";

.source-mode {
  @apply inline-flex cursor-pointer items-center gap-1.5 border border-gray-200 px-2.5 py-2 text-sm text-gray-700
    hover:bg-gray-50 focus-within:outline-2 focus-within:outline-indigo-400 dark:text-gray-200;

  &:has(input:checked) {
    @apply border-indigo-400 bg-indigo-50 text-indigo-800 dark:bg-indigo-500/25 dark:text-indigo-100;
  }
}

.source-form {
  @apply flex flex-wrap gap-2 items-end;

  .field {
    @apply flex flex-col min-w-0 gap-1 text-sm font-medium;
  }

  input, select {
    @apply block max-w-full border-gray-300 text-sm px-2 py-2 focus:border-indigo-400 focus:ring-indigo-400;
  }

  select {
    @apply pr-8;
  }
}

.primary, .secondary {
  @apply inline-flex min-h-9.5 items-center gap-1.5 border px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50;
}

.primary {
  @apply border-indigo-500 bg-indigo-500 text-white enabled:hover:bg-indigo-600;
}

.secondary {
  @apply border-gray-300 enabled:hover:bg-gray-50;
}
</style>
