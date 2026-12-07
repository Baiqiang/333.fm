<script setup lang="ts">
defineProps<{
  user: User
}>()
</script>

<template>
  <div class="flex items-center bg-white dark:bg-gray-900 shadow-xs hover:shadow-md transition-all duration-200">
    <NuxtLink :to="`/profile/${userId(user)}`" class="flex flex-1 items-center gap-3 p-3">
      <UserAvatar :user="user" :link="false" :size="10" />
      <div>
        <div class="font-medium">
          {{ user.name }}
        </div>
        <div v-if="user.wcaId" class="text-sm text-gray-500">
          {{ user.wcaId }}
        </div>
      </div>
    </NuxtLink>
    <NuxtLink
      :to="analysisSearchLink('user', user.wcaId || user.name)"
      class="mx-3 px-2 py-1 text-sm text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950"
    >
      {{ $t('search.userSolutions') }}
    </NuxtLink>
  </div>
</template>
