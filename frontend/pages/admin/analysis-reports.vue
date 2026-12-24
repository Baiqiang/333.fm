<script setup lang="ts">
interface AnalysisReport {
  id: number
  submissionId: number
  parserVersion: number
  note: string
  resolved: boolean
  createdAt: string
  user: User
  submission: Submission & { competition: Competition, scramble: Scramble }
  analysis: (SubmissionAnalysis & { parserVersion: number }) | null
}

const { t } = useI18n()
const route = useRoute()
useSeoMeta({
  title: t('admin.analysisReport.title'),
})
const reports: Ref<AnalysisReport[]> = ref([])
const meta = usePaginationMeta()
const FILTERS = [
  { label: 'all', resolved: undefined },
  { label: 'unresolved', resolved: 'false' },
  { label: 'resolved', resolved: 'true' },
]
async function fetchData() {
  const { data } = await useApi<Pagination<AnalysisReport>>('/analysis/reports', {
    params: {
      page: route.query.page,
      limit: 20,
      resolved: route.query.resolved,
    },
  })
  reports.value = data.value?.items ?? []
  if (data.value)
    meta.value = data.value.meta
}
await fetchData()
async function changeFilter(resolved: string | undefined) {
  await navigateTo({ query: { ...route.query, resolved, page: undefined } })
  await fetchData()
}

/** Endless and reconstruction names already carry the level or round. */
function showsScrambleNumber({ type }: Competition) {
  return type !== CompetitionType.ENDLESS && type !== CompetitionType.WCA_RECONSTRUCTION
}

const reanalyzing = ref(new Set<number>())
async function reanalyze(report: AnalysisReport) {
  const id = report.submissionId
  reanalyzing.value.add(id)
  try {
    const { analysis } = await useClientApi<{ analysis: AnalysisReport['analysis'] }>(`/analysis/${id}/reanalyze`, { method: 'POST' } as any)
    for (const r of reports.value) {
      if (r.submissionId === id)
        r.analysis = analysis
    }
  }
  catch (e: any) {
    alert(e?.data?.message ?? e?.message ?? String(e))
  }
  finally {
    reanalyzing.value.delete(id)
  }
}

const resolving = ref(new Set<number>())
async function toggleResolved(report: AnalysisReport) {
  resolving.value.add(report.id)
  try {
    const { resolved } = await useClientApi<{ resolved: boolean }>(`/analysis/reports/${report.id}/resolve`, {
      method: 'POST',
      body: { resolved: !report.resolved },
    } as any)
    report.resolved = resolved
  }
  catch (e: any) {
    alert(e?.data?.message ?? e?.message ?? String(e))
  }
  finally {
    resolving.value.delete(report.id)
  }
}
</script>

<template>
  <div>
    <Heading1>
      {{ $t('admin.analysisReport.title') }}
    </Heading1>
    <div class="inline-flex bg-gray-100 p-0.5 text-sm mb-3">
      <button
        v-for="filter in FILTERS"
        :key="filter.label"
        type="button"
        class="px-3 py-1 transition-colors"
        :class="route.query.resolved === filter.resolved ? 'bg-indigo-500 text-white font-medium' : 'text-gray-600 hover:text-gray-900'"
        @click="changeFilter(filter.resolved)"
      >
        {{ $t(`admin.analysisReport.${filter.label}`) }}
      </button>
    </div>
    <div v-if="!reports.length" class="text-gray-500">
      {{ $t('admin.analysisReport.empty') }}
    </div>
    <div class="space-y-3">
      <div v-for="report in reports" :key="report.id" class="bg-white shadow-md p-3 text-sm" :class="{ 'opacity-60': report.resolved }">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <CompetitionName
            :competition="report.submission.competition"
            :scramble="report.submission.scramble"
            :submission="report.submission"
            class="text-base font-bold"
          >
            <template v-if="showsScrambleNumber(report.submission.competition)">
              - {{ $t('weekly.scramble', { number: report.submission.scramble.number }) }}
            </template>
          </CompetitionName>
          <NuxtLink
            :to="submissionLink(report.submission.competition, report.submission.scramble, report.submission)"
            class="font-mono text-blue-500"
          >
            #{{ report.submissionId }}
          </NuxtLink>
          <UserAvatarName :user="report.submission.user" />
          <SubmissionMoves :submission="report.submission" :metric="competitionMetric(report.submission.competition)" class="text-base" />
          <DateTime :value="report.submission.createdAt" class="text-gray-500" />
        </div>
        <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-gray-500">
          <span class="inline-flex gap-1">
            {{ $t('admin.analysisReport.reporter') }}:
            <NuxtLink :to="`/profile/${userId(report.user)}`" class="text-blue-500">
              <UserName :user="report.user" />
            </NuxtLink>
          </span>
          <DateTime :value="report.createdAt" />
          <span v-if="report.analysis" :class="{ 'text-green-600': report.analysis.parserVersion > report.parserVersion }">
            {{ $t('admin.analysisReport.version', { reported: report.parserVersion, current: report.analysis.parserVersion }) }}
          </span>
          <span v-else>{{ $t('admin.analysisReport.removed') }}</span>
          <span v-if="report.resolved" class="inline-flex items-center gap-0.5 text-green-600">
            <Icon name="heroicons:check-circle" size="14" />
            {{ $t('admin.analysisReport.resolved') }}
          </span>
          <button
            type="button"
            class="ml-auto px-2 py-0.5 text-white bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 transition-colors"
            :disabled="reanalyzing.has(report.submissionId)"
            @click="reanalyze(report)"
          >
            {{ reanalyzing.has(report.submissionId) ? $t('admin.analysisReport.reanalyzing') : $t('admin.analysisReport.reanalyze') }}
          </button>
          <button
            type="button"
            class="px-2 py-0.5 text-white disabled:opacity-50 transition-colors"
            :class="report.resolved ? 'bg-gray-500 hover:bg-gray-600' : 'bg-green-500 hover:bg-green-600'"
            :disabled="resolving.has(report.id)"
            @click="toggleResolved(report)"
          >
            {{ report.resolved ? $t('admin.analysisReport.reopen') : $t('admin.analysisReport.resolve') }}
          </button>
        </div>
        <div v-if="report.note" class="mt-1 text-orange-600 whitespace-pre-wrap">
          {{ report.note }}
        </div>
        <div class="mt-1 text-gray-400">
          {{ $t('if.scramble.label') }}
        </div>
        <Sequence :sequence="report.submission.scramble.scramble" :source="report.submission.scramble.scramble" />
        <div class="mt-1 text-gray-400">
          {{ $t('weekly.solution.label') }}
        </div>
        <Sequence :sequence="report.submission.solution" :source="report.submission.solution" class="font-mono" />
        <div v-if="report.analysis && (competitionMetric(report.submission.competition) ?? 'HTM') !== 'HTM'" class="text-xs text-gray-400">
          {{ $t('funChallenge.analysisHtmNote') }}
        </div>
        <SubmissionStepAnalysis v-if="report.analysis" :analysis="report.analysis" />
        <Sequence v-if="report.submission.comment" :sequence="report.submission.comment" class="bg-gray-200 dark:bg-gray-800 font-mono" />
      </div>
    </div>
    <Pagination :meta="meta" @update="fetchData" />
  </div>
</template>
