<script setup lang="ts">
import type { NullableFacet, SearchFacet } from '@333fm/utils'
import { ANALYSIS_FILTER_KEYS, countFilterValue, extractAnalysisFilters, FACET_FILTER_KEYS, IMPROVEMENT_RULES, NONE_FILTER_VALUE, removeQueryFilters } from '@333fm/utils'

const { t } = useI18n()
const { timezone } = useDateTime()
const route = useRoute()
const router = useRouter()

const query = ref((route.query.q as string) || '')
const hasStepFilters = (q: string) => Object.keys(extractAnalysisFilters(q).filters).length > 0
const mode = ref<'simple' | 'advanced'>(route.query.mode === 'advanced' || hasStepFilters(query.value) ? 'advanced' : 'simple')
const advancedTab = ref<'submissions' | 'scrambles' | 'competitions'>(
  (['submissions', 'scrambles', 'competitions'] as const).includes(route.query.tab as any)
    ? (route.query.tab as 'submissions' | 'scrambles' | 'competitions')
    : 'submissions',
)

interface SimpleResults {
  users: User[]
  submissions: Submission[]
  scrambles: (Scramble & { competition: Competition })[]
  competitions: Competition[]
}

const simpleResults = ref<SimpleResults>({ users: [], submissions: [], scrambles: [], competitions: [] })
const simpleLoading = ref(false)

const advSubmissions = ref<Submission[]>([])
const advSubmissionsMeta = usePaginationMeta()
const advScrambles = ref<(Scramble & { competition: Competition })[]>([])
const advScramblesMeta = usePaginationMeta()
const advCompetitions = ref<Competition[]>([])
const advCompetitionsMeta = usePaginationMeta()
const advLoading = ref(false)

const minMoves = ref<number | undefined>(route.query.minMoves ? Number(route.query.minMoves) : undefined)
const maxMoves = ref<number | undefined>(route.query.maxMoves ? Number(route.query.maxMoves) : undefined)
const startDate = ref((route.query.startDate as string) || '')
const endDate = ref((route.query.endDate as string) || '')
const competitionType = ref<number | undefined>(route.query.type !== undefined ? Number(route.query.type) : undefined)
const analyzedOnly = ref(route.query.analyzed === '1')
const facets = ref<AnalysisFacets | null>(null)
/** Facets showing all their values instead of the top ones. */
const expandedFacets = ref<SearchFacet[]>([])
type FacetItemKind = 'value' | 'none' | 'more' | 'less'
interface FacetItem {
  facet: SearchFacet
  kind: FacetItemKind
  value: string
  count?: number
  label: string
  active: boolean
}
/** The facet value of an `improve:` filter for one exact number of moves. */
function savedMoves(filter: ReturnType<typeof extractAnalysisFilters>['filters']['improve']) {
  return typeof filter === 'object' && filter.min === filter.max ? String(filter.min) : undefined
}
const facetGroups = computed(() => {
  if (!facets.value)
    return []
  const f = facets.value
  const { filters } = extractAnalysisFilters(query.value)
  const facet = (name: SearchFacet, items: AnalysisFacet[], format: (v: string) => string, active: string | undefined): FacetItem[] =>
    // A selected value outside the top values (or filtering everything out) stays visible to unselect it.
    (active && !items.some(i => i.value === active) ? [{ value: active, count: f.total }, ...items] : items)
      .map(i => ({ facet: name, kind: 'value', value: i.value, count: i.count, label: format(i.value), active: i.value === active }))
  const list = (name: NullableFacet | 'outcome', l: AnalysisFacetList, format: (v: string) => string, active: string | undefined): FacetItem[] => {
    const missing = filters.missing?.includes(name as NullableFacet) ?? false
    const items = facet(name, l.items, format, active)
    if (l.other)
      items.push({ facet: name, kind: 'more', value: '', count: l.other, label: t('search.facetOther'), active: false })
    else if (expandedFacets.value.includes(name))
      items.push({ facet: name, kind: 'less', value: '', label: t('search.facetLess'), active: false })
    if (l.none || missing)
      items.push({ facet: name, kind: 'none', value: NONE_FILTER_VALUE, count: l.none, label: t('search.facetNone'), active: missing })
    return items
  }
  const groups = [
    { key: 'outcome', label: t('search.facets.outcome'), items: list('outcome', f.outcome, v => t(`analysis.outcomes.${v}`), filters.outcome) },
    { key: 'subset', label: t('search.facets.subset'), items: list('subset', f.subset, formatHtrSubset, filters.subset && (f.subset.items.find(i => i.value.split('/').includes(filters.subset!))?.value ?? filters.subset)) },
    { key: 'rzp', label: t('search.facets.rzp'), items: list('rzp', f.rzp, v => v, countFilterValue(filters.rzp, false)) },
    { key: 'arm', label: t('search.facets.arm'), items: list('arm', f.arm, armQuery, countFilterValue(filters.arm, true)) },
    {
      key: 'niss',
      label: t('search.facets.switch'),
      items: [
        ...facet('eoNiss', f.eoNiss ?? [], () => t('analysis.eoNiss'), filters.eoNiss ? 'yes' : undefined),
        ...facet('switch', f.switch, v => t(`analysis.switch.${v}`), filters.switch),
      ],
    },
    { key: 'trigger', label: t('search.facets.trigger'), items: list('trigger', f.trigger, v => v, f.trigger.items.find(i => filters.trigger?.includes(i.value))?.value ?? filters.trigger?.[0]) },
    { key: 'improve', label: t('search.facets.improve'), items: facet('improve', f.improve ?? [], v => t('search.facetSaved', { n: v }), savedMoves(filters.improve)) },
  ]
  return groups.filter(g => g.items.length > 0)
})
const invalidFilters = computed(() => extractAnalysisFilters(query.value).invalid)

/** The `user:` filter of the query, edited by the solver field. */
const player = computed({
  get: () => extractAnalysisFilters(query.value).filters.user ?? '',
  set: (name: string) => {
    const rest = removeQueryFilters(query.value, ['user'])
    query.value = name.trim() ? setQueryFilter(rest, 'user', name.trim()) : rest
  },
})

/** Only solutions that can be improved: any `improve:` filter but `no`. */
const improvableOnly = computed({
  get: () => (extractAnalysisFilters(query.value).filters.improve ?? false) !== false,
  set: (only: boolean) => {
    const rest = removeQueryFilters(query.value, FACET_FILTER_KEYS.improve)
    query.value = only ? setQueryFilter(rest, 'improve', 'yes') : rest
  },
})

/** `key:value` filters written in the query, removable one by one. */
const activeFilters = computed(() => {
  const invalid = new Set(invalidFilters.value)
  return [...query.value.matchAll(/(?<!\S)([a-z]+):(?:"[^"]*"|\S+)/gi)]
    .filter(m => (ANALYSIS_FILTER_KEYS as readonly string[]).includes(m[1].toLowerCase()) && !invalid.has(m[0]))
    .map(m => m[0])
})

function removeFilter(token: string) {
  query.value = query.value.replace(token, ' ').replace(/\s+/g, ' ').trim()
  doAdvancedSubmissionSearch()
}

function clearFilters() {
  query.value = removeQueryFilters(query.value, ANALYSIS_FILTER_KEYS)
  doAdvancedSubmissionSearch()
}

const showSyntax = ref(false)
const SYNTAX_EXAMPLES = [
  { key: 'user', example: 'user:"Name"' },
  { key: 'trigger', example: 'trigger:"R U R"' },
  { key: 'drm', example: 'drm:4c4e' },
  { key: 'sdrm', example: 'sdrm:4c2e' },
  { key: 'arm', example: 'arm:2c1e' },
  { key: 'sarm', example: 'sarm:2c1e' },
  { key: 'switch', example: 'switch:eo' },
  { key: 'subset', example: 'subset:4a2' },
  { key: 'corners', example: 'corners:4b2' },
  { key: 'edges', example: 'edges:<=4' },
  { key: 'qt', example: 'qt:3' },
  { key: 'type', example: 'type:full' },
  { key: 'steps', example: 'dr:<=10' },
  { key: 'optimal', example: 'optimal:dr,htr' },
  { key: 'improve', example: 'improve:>=2' },
  { key: 'rule', example: 'rule:R10' },
  { key: 'niss', example: 'niss:yes' },
  { key: 'eoniss', example: 'eoniss:yes' },
]

function addExample(example: string) {
  const [key] = example.split(':')
  query.value = `${removeQueryFilters(query.value, [key])} ${example}`.trim()
}

function searchRule(rule: string) {
  addExample(`rule:${rule}`)
  handleSearch()
}

const competitionTypes = [
  { value: undefined, label: t('common.all') },
  { value: CompetitionType.WEEKLY, label: 'Weekly' },
  { value: CompetitionType.DAILY, label: 'Daily' },
  { value: CompetitionType.LEAGUE, label: 'League' },
  { value: CompetitionType.PERSONAL_PRACTICE, label: 'Practice' },
  { value: CompetitionType.WCA_RECONSTRUCTION, label: 'WCA' },
]

const queryKey = (q: Record<string, unknown>) => JSON.stringify(Object.keys(q).sort().map(k => [k, q[k]]))
/** The query this page wrote last; other query changes (links in the results) start a new search. */
let ownQuery = ''
function replaceQuery(q: Record<string, string>) {
  ownQuery = queryKey(q)
  router.replace({ query: q })
}

function buildQuery(extra: Record<string, any> = {}) {
  const q: Record<string, string> = {}
  if (query.value.trim())
    q.q = query.value.trim()
  if (mode.value !== 'simple')
    q.mode = mode.value
  if (mode.value === 'advanced') {
    q.tab = advancedTab.value
    if (startDate.value)
      q.startDate = startDate.value
    if (endDate.value)
      q.endDate = endDate.value
    if (advancedTab.value === 'submissions') {
      if (minMoves.value !== undefined && minMoves.value !== null)
        q.minMoves = String(minMoves.value)
      if (maxMoves.value !== undefined && maxMoves.value !== null)
        q.maxMoves = String(maxMoves.value)
      if (analyzedOnly.value)
        q.analyzed = '1'
    }
    if (advancedTab.value === 'competitions' && competitionType.value !== undefined)
      q.type = String(competitionType.value)
  }
  if (extra.page && extra.page > 1)
    q.page = String(extra.page)
  return q
}

async function doSimpleSearch() {
  const q = query.value.trim()
  if (!q)
    return
  replaceQuery(buildQuery())
  simpleLoading.value = true
  try {
    const { data } = await useApi<SimpleResults>('/search', {
      params: { q },
    })
    if (data.value) {
      simpleResults.value = data.value
    }
  }
  finally {
    simpleLoading.value = false
  }
}

function submissionParams(page = 1) {
  const params: Record<string, any> = { page, limit: DEFAULT_LIMIT }
  if (query.value.trim())
    params.q = query.value.trim()
  if (minMoves.value !== undefined && minMoves.value !== null)
    params.minMoves = minMoves.value
  if (maxMoves.value !== undefined && maxMoves.value !== null)
    params.maxMoves = maxMoves.value
  if (startDate.value)
    params.startDate = startDate.value
  if (endDate.value)
    params.endDate = endDate.value
  if (analyzedOnly.value)
    params.analyzed = true
  if (startDate.value || endDate.value)
    params.tz = timezone.value
  return params
}

async function fetchFacets(params: Record<string, any>) {
  const expand = expandedFacets.value.join(',')
  const { data } = await useApi<AnalysisFacets>('/search/submissions/facets', { params: expand ? { ...params, expand } : params })
  return data.value
}

async function toggleFacetExpanded(name: SearchFacet) {
  expandedFacets.value = expandedFacets.value.includes(name)
    ? expandedFacets.value.filter(n => n !== name)
    : [...expandedFacets.value, name]
  facets.value = (await fetchFacets(submissionParams())) ?? facets.value
}

function clickFacet(item: FacetItem) {
  if (item.kind === 'more' || item.kind === 'less')
    toggleFacetExpanded(item.facet)
  else
    toggleFacet(item.facet, item.value, item.active)
}

async function doAdvancedSubmissionSearch(page = 1) {
  replaceQuery(buildQuery({ page }))
  advLoading.value = true
  try {
    const params = submissionParams(page)
    const withFacets = analyzedOnly.value || hasStepFilters(query.value)
    const [{ data }, facetData] = await Promise.all([
      useApi<Pagination<Submission>>('/search/submissions', { params }),
      withFacets ? fetchFacets(params) : null,
    ])
    if (data.value) {
      advSubmissions.value = data.value.items
      advSubmissionsMeta.value = data.value.meta
    }
    facets.value = facetData ?? null
  }
  finally {
    advLoading.value = false
  }
}

async function doAdvancedScrambleSearch(page = 1) {
  replaceQuery(buildQuery({ page }))
  advLoading.value = true
  try {
    const params: Record<string, any> = { page, limit: DEFAULT_LIMIT }
    if (query.value.trim())
      params.q = query.value.trim()
    if (startDate.value)
      params.startDate = startDate.value
    if (endDate.value)
      params.endDate = endDate.value

    const { data } = await useApi<Pagination<Scramble & { competition: Competition }>>('/search/scrambles', { params })
    if (data.value) {
      advScrambles.value = data.value.items
      advScramblesMeta.value = data.value.meta
    }
  }
  finally {
    advLoading.value = false
  }
}

async function doAdvancedCompetitionSearch(page = 1) {
  replaceQuery(buildQuery({ page }))
  advLoading.value = true
  try {
    const params: Record<string, any> = { page, limit: DEFAULT_LIMIT }
    if (query.value.trim())
      params.q = query.value.trim()
    if (competitionType.value !== undefined)
      params.type = competitionType.value
    if (startDate.value)
      params.startDate = startDate.value
    if (endDate.value)
      params.endDate = endDate.value

    const { data } = await useApi<Pagination<Competition>>('/search/competitions', { params })
    if (data.value) {
      advCompetitions.value = data.value.items
      advCompetitionsMeta.value = data.value.meta
    }
  }
  finally {
    advLoading.value = false
  }
}

function handleSearch() {
  if (mode.value === 'simple' && hasStepFilters(query.value))
    switchToAdvanced('submissions')
  else if (mode.value === 'simple')
    doSimpleSearch()
  else
    doAdvancedSearch()
}

/** Select a facet value, replacing the facet's filter, or unselect it when already selected. */
function toggleFacet(name: SearchFacet, value: string, active: boolean) {
  const keys = FACET_FILTER_KEYS[name]
  const rest = removeQueryFilters(query.value, keys)
  query.value = active ? rest : setQueryFilter(rest, keys[0], name === 'arm' ? armQuery(value) : value)
  doAdvancedSubmissionSearch()
}

function doAdvancedSearch(page = 1) {
  if (advancedTab.value === 'submissions')
    doAdvancedSubmissionSearch(page)
  else if (advancedTab.value === 'scrambles')
    doAdvancedScrambleSearch(page)
  else
    doAdvancedCompetitionSearch(page)
}

function switchToAdvanced(tab: 'submissions' | 'scrambles' | 'competitions') {
  mode.value = 'advanced'
  advancedTab.value = tab
  doAdvancedSearch()
}

function setMode(m: 'simple' | 'advanced') {
  mode.value = m
  if (m === 'simple')
    doSimpleSearch()
  else
    doAdvancedSearch()
}

function setAdvancedTab(tab: 'submissions' | 'scrambles' | 'competitions') {
  advancedTab.value = tab
  doAdvancedSearch()
}

const hasSimpleResults = computed(() => {
  const r = simpleResults.value
  return r.users.length > 0 || r.submissions.length > 0 || r.scrambles.length > 0 || r.competitions.length > 0
})

function searchFromRoute() {
  if (mode.value === 'simple' && route.query.q) {
    doSimpleSearch()
  }
  else if (mode.value === 'advanced') {
    const page = route.query.page ? Number(route.query.page) : 1
    doAdvancedSearch(page)
  }
}
searchFromRoute()

watch(() => route.query, (q) => {
  if (queryKey(q) === ownQuery)
    return
  query.value = (q.q as string) || ''
  mode.value = q.mode === 'advanced' || hasStepFilters(query.value) ? 'advanced' : 'simple'
  advancedTab.value = (['submissions', 'scrambles', 'competitions'] as const).includes(q.tab as any)
    ? (q.tab as 'submissions' | 'scrambles' | 'competitions')
    : 'submissions'
  minMoves.value = q.minMoves ? Number(q.minMoves) : undefined
  maxMoves.value = q.maxMoves ? Number(q.maxMoves) : undefined
  startDate.value = (q.startDate as string) || ''
  endDate.value = (q.endDate as string) || ''
  competitionType.value = q.type !== undefined ? Number(q.type) : undefined
  analyzedOnly.value = q.analyzed === '1'
  searchFromRoute()
})

useSeoMeta({ title: t('search.title') })
</script>

<template>
  <div class="py-6 max-w-4xl mx-auto">
    <h1 class="text-2xl font-bold font-poppins mb-4">
      {{ $t('search.title') }}
    </h1>

    <form class="flex mb-2 shadow-sm" @submit.prevent="handleSearch">
      <div class="relative flex-1">
        <Icon name="heroicons:magnifying-glass" size="18" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          v-model="query"
          type="text"
          class="block w-full h-11 pl-10 border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
          :placeholder="$t('search.placeholder')"
        >
      </div>
      <button type="submit" class="h-11 px-6 bg-indigo-500 hover:bg-indigo-600 text-white font-medium transition-colors">
        {{ $t('search.title') }}
      </button>
    </form>
    <div class="flex flex-wrap items-center gap-x-3 text-xs text-gray-500 mb-1">
      <span>{{ $t('search.quoteHint') }}</span>
      <button class="text-indigo-500 hover:text-indigo-700" @click="showSyntax = !showSyntax">
        {{ $t('search.syntax') }}
        <Icon :name="showSyntax ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'" size="10" />
      </button>
    </div>
    <TransitionExpand>
      <div v-if="showSyntax" class="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-3 mt-1">
        <button
          v-for="item in SYNTAX_EXAMPLES"
          :key="item.key"
          class="flex items-baseline gap-2 text-left hover:bg-indigo-50 dark:hover:bg-indigo-950 px-1"
          @click="addExample(item.example)"
        >
          <code class="text-indigo-600 dark:text-indigo-300 shrink-0">{{ item.example }}</code>
          <span class="text-gray-500">{{ $t(`search.syntaxHelp.${item.key}`) }}</span>
        </button>
        <div class="sm:col-span-2 mt-2 pt-2 border-t border-gray-200 dark:border-gray-800">
          <div class="text-gray-500 mb-1">
            {{ $t('search.rules') }}
          </div>
          <button
            v-for="method in ['slice', 'blockyfish']"
            :key="method"
            class="flex items-baseline gap-2 w-full text-left hover:bg-indigo-50 dark:hover:bg-indigo-950 px-1"
            @click="searchRule(method)"
          >
            <code class="text-indigo-600 dark:text-indigo-300 shrink-0 w-20">{{ method }}</code>
            <span class="text-gray-600 dark:text-gray-400">{{ $t(`search.ruleMethods.${method}`) }}</span>
          </button>
          <button
            v-for="rule in IMPROVEMENT_RULES"
            :key="rule.id"
            class="flex items-baseline gap-2 w-full text-left hover:bg-indigo-50 dark:hover:bg-indigo-950 px-1"
            @click="searchRule(rule.id)"
          >
            <code class="text-indigo-600 dark:text-indigo-300 shrink-0 w-20">{{ rule.id }}</code>
            <code class="text-gray-600 dark:text-gray-400">{{ rule.example }}</code>
          </button>
        </div>
      </div>
    </TransitionExpand>
    <p v-if="invalidFilters.length" class="text-sm text-orange-600 mt-1">
      {{ $t('search.invalidFilters', { filters: invalidFilters.join(' ') }) }}
    </p>

    <div class="flex gap-2 mt-4 mb-4 border-b border-gray-200 dark:border-gray-800">
      <button
        class="px-4 py-2 -mb-px font-medium transition-colors duration-200 border-b-2"
        :class="mode === 'simple' ? 'text-indigo-600 border-indigo-500' : 'text-gray-500 border-transparent hover:text-gray-700'"
        @click="setMode('simple')"
      >
        {{ $t('search.simple') }}
      </button>
      <button
        class="px-4 py-2 -mb-px font-medium transition-colors duration-200 border-b-2"
        :class="mode === 'advanced' ? 'text-indigo-600 border-indigo-500' : 'text-gray-500 border-transparent hover:text-gray-700'"
        @click="setMode('advanced')"
      >
        {{ $t('search.advanced') }}
      </button>
    </div>

    <template v-if="mode === 'simple'">
      <div v-if="simpleLoading" class="text-center py-8 text-gray-500">
        <Icon name="heroicons:arrow-path" size="24" class="animate-spin" />
      </div>
      <template v-else-if="hasSimpleResults">
        <section v-if="simpleResults.users.length > 0" class="mb-6">
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-lg font-bold font-poppins">
              {{ $t('search.users') }}
            </h2>
          </div>
          <div class="grid gap-2">
            <SearchUserItem v-for="user in simpleResults.users" :key="user.id" :user="user" />
          </div>
        </section>

        <section v-if="simpleResults.submissions.length > 0" class="mb-6">
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-lg font-bold font-poppins">
              {{ $t('search.submissions') }}
            </h2>
            <button class="text-sm text-indigo-500 hover:text-indigo-700" @click="switchToAdvanced('submissions')">
              {{ $t('search.viewMore') }}
            </button>
          </div>
          <Submission
            v-for="s in simpleResults.submissions"
            :key="s.id"
            :submission="s"
            always-expanded
          />
        </section>

        <section v-if="simpleResults.scrambles.length > 0" class="mb-6">
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-lg font-bold font-poppins">
              {{ $t('search.scrambles') }}
            </h2>
            <button class="text-sm text-indigo-500 hover:text-indigo-700" @click="switchToAdvanced('scrambles')">
              {{ $t('search.viewMore') }}
            </button>
          </div>
          <div class="grid gap-2">
            <SearchScrambleItem v-for="sc in simpleResults.scrambles" :key="sc.id" :scramble="sc" />
          </div>
        </section>

        <section v-if="simpleResults.competitions.length > 0" class="mb-6">
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-lg font-bold font-poppins">
              {{ $t('search.competitions') }}
            </h2>
            <button class="text-sm text-indigo-500 hover:text-indigo-700" @click="switchToAdvanced('competitions')">
              {{ $t('search.viewMore') }}
            </button>
          </div>
          <div class="grid gap-2">
            <SearchCompetitionItem v-for="c in simpleResults.competitions" :key="c.id" :competition="c" />
          </div>
        </section>
      </template>
      <div v-else-if="route.query.q" class="text-center py-8 text-gray-500">
        {{ $t('search.noResults') }}
      </div>
    </template>

    <template v-else>
      <div class="inline-flex mb-4 border border-gray-200 dark:border-gray-800">
        <button
          v-for="tab in (['submissions', 'scrambles', 'competitions'] as const)"
          :key="tab"
          class="px-4 py-1.5 text-sm font-medium transition-colors duration-200"
          :class="advancedTab === tab ? 'bg-indigo-500 text-white' : 'bg-white dark:bg-gray-900 text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800'"
          @click="setAdvancedTab(tab)"
        >
          {{ $t(`search.${tab}`) }}
        </button>
      </div>

      <form v-if="advancedTab === 'submissions'" class="bg-white dark:bg-gray-900 shadow-sm p-4 mb-4" @submit.prevent="doAdvancedSubmissionSearch()">
        <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div class="col-span-2 md:col-span-1">
            <label class="block text-xs text-gray-500 mb-1">{{ $t('search.filters.user') }}</label>
            <input
              v-model.lazy="player"
              type="text"
              class="block w-full text-sm shadow-xs border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
              :placeholder="$t('search.filters.userPlaceholder')"
            >
          </div>
          <div>
            <label class="block text-xs text-gray-500 mb-1">{{ $t('search.filters.minMoves') }}</label>
            <input v-model.number="minMoves" type="number" min="0" class="block w-full text-sm shadow-xs border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50">
          </div>
          <div>
            <label class="block text-xs text-gray-500 mb-1">{{ $t('search.filters.maxMoves') }}</label>
            <input v-model.number="maxMoves" type="number" min="0" class="block w-full text-sm shadow-xs border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50">
          </div>
          <div>
            <label class="block text-xs text-gray-500 mb-1">{{ $t('search.filters.startDate') }}</label>
            <input v-model="startDate" type="date" class="block w-full text-sm shadow-xs border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50">
          </div>
          <div>
            <label class="block text-xs text-gray-500 mb-1">{{ $t('search.filters.endDate') }}</label>
            <input v-model="endDate" type="date" class="block w-full text-sm shadow-xs border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50">
          </div>
        </div>
        <div class="mt-3 flex items-center justify-between gap-3">
          <div class="flex flex-wrap gap-x-4 gap-y-1">
            <label class="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
              <input v-model="analyzedOnly" type="checkbox" class="text-indigo-500 focus:ring-indigo-200/50" @change="doAdvancedSubmissionSearch()">
              {{ $t('search.analyzedOnly') }}
            </label>
            <label class="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
              <input v-model="improvableOnly" type="checkbox" class="text-indigo-500 focus:ring-indigo-200/50" @change="doAdvancedSubmissionSearch()">
              {{ $t('search.improvableOnly') }}
            </label>
          </div>
          <button type="submit" class="bg-indigo-500 hover:bg-indigo-600 text-white px-5 py-1.5 text-sm font-medium transition-colors">
            {{ $t('search.title') }}
          </button>
        </div>
      </form>

      <div
        v-if="advancedTab === 'submissions' && (activeFilters.length || facetGroups.length)"
        class="bg-white dark:bg-gray-900 shadow-sm p-4 mb-4 space-y-2 text-xs"
      >
        <div v-if="activeFilters.length" class="flex flex-wrap items-center gap-1" :class="facetGroups.length && 'pb-2 border-b border-gray-100 dark:border-gray-800'">
          <span class="w-20 shrink-0 text-gray-500">{{ $t('search.activeFilters') }}</span>
          <button
            v-for="token in activeFilters"
            :key="token"
            class="inline-flex items-center gap-1 px-1.5 py-0.5 bg-indigo-500 text-white hover:bg-indigo-600 font-mono"
            @click="removeFilter(token)"
          >
            {{ token }}
            <Icon name="heroicons:x-mark-16-solid" size="12" />
          </button>
          <button class="ml-1 text-gray-500 hover:text-indigo-600 underline" @click="clearFilters">
            {{ $t('search.clearFilters') }}
          </button>
        </div>
        <div v-for="group in facetGroups" :key="group.key" class="flex items-start gap-1">
          <span class="w-20 shrink-0 pt-0.5 text-gray-500">{{ group.label }}</span>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="item in group.items"
              :key="`${item.facet}:${item.kind}:${item.value}`"
              class="inline-flex items-center gap-1 px-1.5 py-0.5 transition-colors"
              :class="[
                group.key === 'trigger' && item.kind === 'value' && 'font-mono',
                item.active
                  ? 'bg-indigo-500 text-white hover:bg-indigo-600'
                  : item.kind === 'more' || item.kind === 'less'
                    ? 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900'
                    : item.kind === 'none'
                      ? 'bg-gray-100 dark:bg-gray-800 text-gray-500 italic hover:bg-indigo-100 dark:hover:bg-indigo-900'
                      : 'bg-gray-100 dark:bg-gray-800 hover:bg-indigo-100 dark:hover:bg-indigo-900',
              ]"
              :title="item.kind === 'more' ? $t('search.facetShowAll') : undefined"
              @click="clickFacet(item)"
            >
              {{ item.label }}
              <span v-if="item.count !== undefined" :class="item.active ? 'text-indigo-100' : 'text-gray-400'">{{ item.count }}</span>
              <Icon v-if="item.kind === 'more'" name="heroicons:chevron-down-16-solid" size="12" />
              <Icon v-if="item.kind === 'less'" name="heroicons:chevron-up-16-solid" size="12" />
              <Icon v-if="item.active" name="heroicons:x-mark-16-solid" size="12" />
            </button>
          </div>
        </div>
      </div>

      <div v-if="advancedTab === 'scrambles'" class="bg-white dark:bg-gray-900 shadow-sm p-4 mb-4">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs text-gray-500 mb-1">{{ $t('search.filters.startDate') }}</label>
            <input
              v-model="startDate"
              type="date"
              class="block w-full text-sm shadow-xs border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
            >
          </div>
          <div>
            <label class="block text-xs text-gray-500 mb-1">{{ $t('search.filters.endDate') }}</label>
            <input
              v-model="endDate"
              type="date"
              class="block w-full text-sm shadow-xs border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
            >
          </div>
        </div>
        <button
          class="mt-3 bg-indigo-500 hover:bg-indigo-600 text-white px-4 py-2 text-sm shadow-md hover:shadow-lg transition-all duration-200"
          @click="doAdvancedScrambleSearch()"
        >
          {{ $t('search.title') }}
        </button>
      </div>

      <div v-if="advancedTab === 'competitions'" class="bg-white dark:bg-gray-900 shadow-sm p-4 mb-4">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs text-gray-500 mb-1">{{ $t('search.filters.type') }}</label>
            <select
              v-model="competitionType"
              class="block w-full text-sm shadow-xs border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
            >
              <option v-for="ct in competitionTypes" :key="String(ct.value)" :value="ct.value">
                {{ ct.label }}
              </option>
            </select>
          </div>
          <div>
            <label class="block text-xs text-gray-500 mb-1">{{ $t('search.filters.startDate') }}</label>
            <input
              v-model="startDate"
              type="date"
              class="block w-full text-sm shadow-xs border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
            >
          </div>
          <div>
            <label class="block text-xs text-gray-500 mb-1">{{ $t('search.filters.endDate') }}</label>
            <input
              v-model="endDate"
              type="date"
              class="block w-full text-sm shadow-xs border-gray-300 dark:border-gray-700 dark:bg-gray-900 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
            >
          </div>
        </div>
        <button
          class="mt-3 bg-indigo-500 hover:bg-indigo-600 text-white px-4 py-2 text-sm shadow-md hover:shadow-lg transition-all duration-200"
          @click="doAdvancedCompetitionSearch()"
        >
          {{ $t('search.title') }}
        </button>
      </div>

      <div v-if="advLoading" class="text-center py-8 text-gray-500">
        <Icon name="heroicons:arrow-path" size="24" class="animate-spin" />
      </div>
      <template v-else>
        <template v-if="advancedTab === 'submissions'">
          <div v-if="advSubmissionsMeta.totalItems > 0" class="flex items-center justify-between mb-3 text-sm text-gray-500">
            <span>{{ $t('search.totalResults', { total: advSubmissionsMeta.totalItems }) }}</span>
            <span class="text-xs">{{ $t('search.sortedByDate') }}</span>
          </div>
          <div v-if="advSubmissions.length > 0">
            <template v-for="s in advSubmissions" :key="s.id">
              <Submission
                v-if="s.competition?.type !== CompetitionType.PERSONAL_PRACTICE"
                :submission="s"
                always-expanded
              />
              <Spoiler v-else :spoiled="competitionName(s.competition, s.scramble)">
                <Submission
                  :submission="s"
                  always-expanded
                />
              </Spoiler>
            </template>
          </div>
          <div v-else-if="advSubmissionsMeta.totalItems === 0 && advSubmissionsMeta.currentPage > 0" class="text-center py-8 text-gray-500">
            {{ $t('search.noResults') }}
          </div>
          <Pagination :meta="advSubmissionsMeta" @update="doAdvancedSubmissionSearch" />
        </template>
        <template v-if="advancedTab === 'scrambles'">
          <div v-if="advScramblesMeta.totalItems > 0" class="mb-3">
            <span class="text-sm text-gray-500">{{ $t('search.totalResults', { total: advScramblesMeta.totalItems }) }}</span>
          </div>
          <div v-if="advScrambles.length > 0" class="grid gap-2">
            <SearchScrambleItem v-for="sc in advScrambles" :key="sc.id" :scramble="sc" />
          </div>
          <div v-else-if="advScramblesMeta.totalItems === 0 && advScramblesMeta.currentPage > 0" class="text-center py-8 text-gray-500">
            {{ $t('search.noResults') }}
          </div>
          <Pagination :meta="advScramblesMeta" @update="doAdvancedScrambleSearch" />
        </template>
        <template v-if="advancedTab === 'competitions'">
          <div v-if="advCompetitionsMeta.totalItems > 0" class="mb-3">
            <span class="text-sm text-gray-500">{{ $t('search.totalResults', { total: advCompetitionsMeta.totalItems }) }}</span>
          </div>
          <div v-if="advCompetitions.length > 0" class="grid gap-2">
            <SearchCompetitionItem v-for="c in advCompetitions" :key="c.id" :competition="c" />
          </div>
          <div v-else-if="advCompetitionsMeta.totalItems === 0 && advCompetitionsMeta.currentPage > 0" class="text-center py-8 text-gray-500">
            {{ $t('search.noResults') }}
          </div>
          <Pagination :meta="advCompetitionsMeta" @update="doAdvancedCompetitionSearch" />
        </template>
      </template>
    </template>
  </div>
</template>
