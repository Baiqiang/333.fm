<script setup lang="ts">
const props = defineProps<{
  competition: PastCompetition
}>()
const i18n = useI18n()
const metric = computed(() => competitionMetric(props.competition))
const name = computed(() => props.competition.type === CompetitionType.FUN_CHALLENGE
  ? competitionName(props.competition, undefined, i18n)
  : props.competition.name)
</script>

<template>
  <div>
    <NuxtLink :to="competitionPath(competition)" class="text-blue-500 flex items-center">
      <h3 class="font-bold text-lg my-2">
        {{ name }}
      </h3>
      <Icon name="solar:double-alt-arrow-right-linear" size="16" />
    </NuxtLink>
    <div v-for="winner in competition.winners" :key="winner.id" class="mb-1">
      <UserAvatarName :user="winner.user" class="gap-1">
        <template v-if="competition.format === CompetitionFormat.MO3">
          {{ formatResult(winner.average, 2) }} ({{ winner.values.map(v => formatResult(v)).join(', ') }})
        </template>
        <template v-else>
          {{ formatResult(winner.best) }}
        </template>
        <span v-if="metric" class="text-xs text-gray-500">{{ metric }}</span>
      </UserAvatarName>
    </div>
  </div>
</template>
