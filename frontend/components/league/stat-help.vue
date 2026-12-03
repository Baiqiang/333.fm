<script setup lang="ts">
defineProps<{
  id: string
  text: string
  align?: 'left' | 'right'
}>()
</script>

<template>
  <span class="group relative inline-flex align-middle">
    <button
      type="button"
      class="cursor-help rounded-full focus-visible:outline-2 focus-visible:outline-current"
      :aria-label="text"
      :aria-describedby="id"
    >
      <Icon name="heroicons:question-mark-circle" class="size-4" />
    </button>
    <span
      :id="id"
      role="tooltip"
      :class="align === 'left' ? 'left-0' : 'right-0'"
      class="pointer-events-none absolute top-full z-20 mt-2 hidden w-64 whitespace-normal rounded bg-gray-900 p-3 text-left text-xs font-normal leading-relaxed text-white shadow-lg group-hover:block group-focus-within:block"
    >
      {{ text }}
    </span>
  </span>
</template>
