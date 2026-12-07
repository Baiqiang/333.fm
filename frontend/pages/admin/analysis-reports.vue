<script setup lang="ts">
interface AnalysisReport {
  id: number
  submissionId: number
  parserVersion: number
  note: string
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
async function fetchData() {
  const { data } = await useApi<Pagination<AnalysisReport>>('/analysis/reports', {
    params: {
      page: route.query.page,
      limit: 20,
    },
  })
  reports.value = data.value?.items ?? []
  if (data.value)
    meta.value = data.value.meta
}
await fetchData()
</script>

<template>
  <div>
    <Heading1>
      {{ $t('admin.analysisReport.title') }}
    </Heading1>
    <div v-if="!reports.length" class="text-gray-500">
      {{ $t('admin.analysisReport.empty') }}
    </div>
    <div class="space-y-3">
      <div v-for="report in reports" :key="report.id" class="bg-white shadow-md p-3 text-sm">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-gray-500">
          <NuxtLink
            :to="submissionLink(report.submission.competition, report.submission.scramble, report.submission)"
            class="font-mono text-blue-500"
          >
            #{{ report.submissionId }}
          </NuxtLink>
          <span>{{ competitionName(report.submission.competition, report.submission.scramble) }}</span>
          <span>{{ $t('admin.analysisReport.reporter') }}: {{ report.user.name }}</span>
          <DateTime :value="report.createdAt" />
          <span v-if="report.analysis" :class="{ 'text-green-600': report.analysis.parserVersion > report.parserVersion }">
            {{ $t('admin.analysisReport.version', { reported: report.parserVersion, current: report.analysis.parserVersion }) }}
          </span>
          <span v-else>{{ $t('admin.analysisReport.removed') }}</span>
        </div>
        <div v-if="report.note" class="mt-1 text-orange-600 whitespace-pre-wrap">
          {{ report.note }}
        </div>
        <div class="mt-1 font-mono">
          {{ report.submission.solution }}
        </div>
        <SubmissionStepAnalysis v-if="report.analysis" :analysis="report.analysis" />
        <Sequence v-if="report.submission.comment" :sequence="report.submission.comment" class="bg-gray-200 dark:bg-gray-800 font-mono" />
      </div>
    </div>
    <Pagination :meta="meta" @update="fetchData" />
  </div>
</template>
