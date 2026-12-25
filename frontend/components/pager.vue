<script setup lang="ts">
const props = defineProps<{
  page: number
  isCurrent?: boolean
}>()
const emit = defineEmits<{
  update: [number]
}>()
const route = useRoute()
const link = computed(() => {
  const page = props.page.toString() === '1' ? undefined : props.page.toString()
  return {
    path: route.path,
    hash: route.hash,
    query: {
      ...route.query,
      page,
    },
  }
})
async function goToPage(e: MouseEvent) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
    return
  e.preventDefault()
  window.scrollTo({ top: 0, behavior: 'smooth' })
  await navigateTo(link.value)
  emit('update', props.page)
}
</script>

<template>
  <NuxtLink v-slot="{ href }" :to="link" custom>
    <a :href="href" class="px-3 py-1" :class="{ 'bg-blue-500 text-white cursor-pointer': !isCurrent, 'bg-gray-200 dark:bg-gray-700 text-black dark:text-gray-200': isCurrent }" @click="goToPage">
      {{ page }}
    </a>
  </NuxtLink>
</template>
