<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

const props = defineProps<{
  title: string
  rows: { value: number, count: number }[]
  /** Values from this one up are merged into a single `N+` bar. */
  tailFrom?: number
  /** Receives a numeric filter: `5`, or `>=7` for the merged bar. */
  link?: (filter: string) => RouteLocationRaw
}>()

const NuxtLink = resolveComponent('NuxtLink')

/** Consecutive values from min to max, with missing ones as zero. */
const bars = computed(() => {
  if (!props.rows.length)
    return []
  const tail = props.tailFrom
  const counts = new Map<number, number>()
  for (const r of props.rows) {
    const value = tail !== undefined && r.value > tail ? tail : r.value
    counts.set(value, (counts.get(value) ?? 0) + r.count)
  }
  const min = Math.min(...counts.keys())
  const max = Math.max(...counts.keys())
  return Array.from({ length: max - min + 1 }, (_, i) => {
    const value = min + i
    const merged = value === tail
    return {
      value,
      label: merged ? `${value}+` : String(value),
      filter: merged ? `>=${value}` : String(value),
      count: counts.get(value) ?? 0,
    }
  })
})
const total = computed(() => props.rows.reduce((sum, r) => sum + r.count, 0))
const maxCount = computed(() => Math.max(1, ...bars.value.map(b => b.count)))
const mean = computed(() => total.value ? props.rows.reduce((sum, r) => sum + r.value * r.count, 0) / total.value : 0)
const showLabel = (value: number) => bars.value.length <= 20 || value % 5 === 0 || value === props.tailFrom
</script>

<template>
  <div v-if="bars.length" class="bg-white dark:bg-gray-900 shadow-md p-3">
    <div class="flex items-baseline justify-between gap-2 mb-2">
      <h3 class="font-bold font-poppins">
        {{ title }}
      </h3>
      <span class="text-xs text-gray-500 font-mono">n={{ total }} μ={{ mean.toFixed(2) }}</span>
    </div>
    <div class="flex items-end gap-px h-32">
      <component
        :is="link && bar.count ? NuxtLink : 'div'"
        v-for="bar in bars"
        :key="bar.value"
        :to="link && bar.count ? link(bar.filter) : undefined"
        class="group flex-1 min-w-0 h-full flex flex-col justify-end"
        :title="`${bar.label}: ${bar.count} (${(bar.count / total * 100).toFixed(1)}%)`"
      >
        <div
          class="bg-indigo-400 group-hover:bg-indigo-600 transition-colors"
          :style="{ height: `${(bar.count / maxCount) * 100}%` }"
        />
      </component>
    </div>
    <div class="flex gap-px border-t border-gray-300 dark:border-gray-700 pt-0.5">
      <span
        v-for="bar in bars"
        :key="bar.value"
        class="flex-1 min-w-0 text-center text-[10px] text-gray-500 font-mono overflow-visible whitespace-nowrap"
      >
        {{ showLabel(bar.value) ? bar.label : '' }}
      </span>
    </div>
  </div>
</template>
