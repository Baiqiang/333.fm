<script setup lang="ts">
const props = defineProps<{
  /** Share in [0, 1]. */
  share: number
}>()

const parts = computed(() => splitPercent(props.share))
</script>

<template>
  <span class="whitespace-nowrap">{{ parts.lead }}<template v-if="parts.zeros"><sub class="text-[0.7em]">{{ parts.zeros }}</sub>{{ parts.digits }}</template>%</span>
</template>
