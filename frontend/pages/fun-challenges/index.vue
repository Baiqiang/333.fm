<script setup lang="ts">
const { data: active } = await useApi<{ onGoing: Competition[], upcoming: Competition[] }>('/fun-challenges/active')
const { data: past } = await useApi<Pagination<PastCompetition>>('/fun-challenges')
const i18n = useI18n()
const { t } = i18n
const dayjs = useDayjs()
useSeoMeta({
  title: t('funChallenge.title'),
})
</script>

<template>
  <div class="grid grid-cols-12 gap-2">
    <div class="col-span-12 md:col-span-9">
      <Heading1>
        {{ $t('funChallenge.title') }}
      </Heading1>
      <div v-if="!active?.onGoing.length" class="font-semibold my-4">
        {{ $t('funChallenge.pending') }}
      </div>
      <div v-for="competition in active?.onGoing" :key="competition.id" class="bg-white shadow-md p-4 mb-3">
        <h2 class="font-bold text-lg md:text-2xl mb-1">
          {{ competitionName(competition, undefined, i18n) }}
        </h2>
        <div class="text-sm text-gray-500 mb-2">
          {{ $t(`funChallenge.types.${competition.subType}`) }} · {{ $t('funChallenge.metric') }}: {{ competitionMetric(competition) }}
        </div>
        <WeeklySummary :competition="competition" />
      </div>
      <template v-if="active?.upcoming.length">
        <h2 class="font-bold text-lg md:text-2xl my-2">
          {{ $t('funChallenge.upcoming') }}
        </h2>
        <div v-for="competition in active.upcoming" :key="competition.id" class="mb-2">
          <NuxtLink :to="competitionPath(competition)" class="text-indigo-500 font-bold">
            {{ competitionName(competition, undefined, i18n) }}
          </NuxtLink>
          <div class="text-sm text-gray-500">
            {{ dayjs(competition.startTime).format('YYYY-MM-DD HH:mm') }} - {{ dayjs(competition.endTime).format('YYYY-MM-DD HH:mm') }}
          </div>
        </div>
      </template>
    </div>
    <div v-if="past!.items.length > 0" class="col-span-12 md:col-span-3">
      <h2 class="font-bold text-lg md:text-2xl my-2">
        {{ $t('funChallenge.past') }}
      </h2>
      <DailyWinner v-for="competition in past?.items" :key="competition.id" :competition="competition" />
    </div>
  </div>
</template>
