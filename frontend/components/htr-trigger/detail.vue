<script setup lang="ts">
import type { HTRTrigger, HTRTriggerMean } from '~/utils/htr-triggers'

const props = defineProps<{
  trigger: HTRTrigger
}>()

const emit = defineEmits<{
  close: []
}>()

const grouping = ref<HTRTriggerMean>('solution')

const lengths = computed(() => {
  const all = Object.values(props.trigger.distributions).flatMap(d => d.map(([n]) => n))
  const min = Math.min(...all)
  return Array.from({ length: Math.max(...all) - min + 1 }, (_, i) => min + i)
})

const distributionRows = computed(() => HTR_TRIGGER_MEANS.map(key => ({
  key,
  counts: Object.fromEntries(props.trigger.distributions[key]) as Record<number, number>,
  mean: props.trigger.metrics[key],
})))

const groupedRows = computed(() => {
  const counts = Object.fromEntries(props.trigger.distributions[grouping.value]) as Record<number, number>
  return props.trigger.grouped[grouping.value].map(row => ({
    length: row[grouping.value],
    count: counts[row[grouping.value]],
    means: row,
  }))
})

function countTitle(count: number) {
  return `${count.toLocaleString('en-US')} / ${props.trigger.count.toLocaleString('en-US')}`
}
const groupedColumns = computed(() => HTR_TRIGGER_MEANS.filter(key => key !== grouping.value))

onKeyStroke('Escape', () => emit('close'))

const scrollLock = useScrollLock(import.meta.client ? document.body : null)
onMounted(() => scrollLock.value = true)
onUnmounted(() => scrollLock.value = false)
</script>

<template>
  <div class="fixed inset-0 z-[60] flex md:items-center justify-center bg-black/50 md:p-6" @click="emit('close')">
    <div class="htr-trigger-detail-panel bg-white shadow-lg w-full md:max-w-3xl lg:max-w-5xl h-dvh md:h-auto md:max-h-[90dvh] overflow-y-auto overscroll-contain border-t-4" :class="HTR_GROUP_STYLES[trigger.group].border" @click.stop>
      <div class="sticky top-0 z-10 bg-white flex items-start justify-between gap-4 px-4 md:px-5 pt-3 pb-2 mb-2 border-b border-gray-100">
        <div class="min-w-0">
          <div class="font-poppins font-semibold text-xl">
            {{ formatHtrSubset(trigger.name) }}
            <span class="ml-1 text-sm font-normal text-gray-500">{{ trigger.qt }}QT</span>
          </div>
          <NuxtLink
            :to="{ path: '/tools/htr-subset-stats', query: { subset: trigger.subset } }"
            class="text-xs md:text-sm text-indigo-500 hover:underline"
          >
            {{ $t('tools.htrSubsetStats.viewStats') }} →
          </NuxtLink>
        </div>
        <button class="shrink-0 w-9 h-9 -mr-2 text-gray-400 hover:text-gray-600 text-3xl leading-none" @click="emit('close')">
          ×
        </button>
      </div>
      <div class="px-4 md:px-5 pb-6">
        <div class="flex items-center gap-4 mb-5">
          <HtrTriggerCube :trigger="trigger.trigger" class="w-24 h-28 shrink-0" />
          <div>
            <div class="text-xs text-gray-500 mb-1">
              {{ $t('tools.htrTriggers.column.trigger') }}
            </div>
            <div class="font-mono">
              {{ trigger.trigger }}
              <span class="text-gray-400">({{ trigger.moves }})</span>
            </div>
            <div class="text-xs text-gray-500 mt-2 tabular-nums">
              {{ $t('tools.htrTriggers.states', { n: trigger.count.toLocaleString('en-US') }) }}
              ·
              <HtrTriggerPercent :share="trigger.metrics.probability" />
            </div>
          </div>
        </div>

        <h3 class="font-poppins font-semibold mb-1">
          {{ $t('tools.htrTriggers.distribution') }}
        </h3>
        <p class="text-xs text-gray-500 mb-2">
          {{ $t('tools.htrTriggers.distributionHint') }}
        </p>
        <div class="overflow-x-auto mb-5">
          <table class="w-full text-xs tabular-nums">
            <thead>
              <tr class="text-gray-500">
                <th class="p-1 text-left" />
                <th v-for="n in lengths" :key="n" class="px-0.5 py-1 text-center">
                  {{ n }}
                </th>
                <th class="p-1 text-right">
                  {{ $t('tools.htrSubsetStats.average') }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in distributionRows" :key="r.key" class="border-t border-gray-100">
                <td class="p-1 font-semibold whitespace-nowrap">
                  {{ $t(`tools.htrTriggers.metric.${r.key}`) }}
                </td>
                <td
                  v-for="n in lengths"
                  :key="n"
                  class="px-0.5 py-1 text-center"
                  :style="r.counts[n] ? { background: `rgba(99, 102, 241, ${Math.sqrt(r.counts[n] / trigger.count) * 0.9})` } : {}"
                  :class="(r.counts[n] ?? 0) > trigger.count * 0.3 ? 'text-white' : ''"
                  :title="r.counts[n] ? countTitle(r.counts[n]) : undefined"
                >
                  <HtrTriggerPercent v-if="r.counts[n]" :share="r.counts[n] / trigger.count" />
                </td>
                <td class="p-1 text-right font-semibold">
                  {{ r.mean.toFixed(3) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h3 class="font-poppins font-semibold">
            {{ $t('tools.htrTriggers.grouped') }}
          </h3>
          <div class="flex gap-1">
            <button
              v-for="key in HTR_TRIGGER_MEANS"
              :key="key"
              class="px-2 py-0.5 text-xs border transition-all duration-200"
              :class="grouping === key ? 'bg-indigo-500 text-white border-indigo-500' : 'border-gray-300 text-gray-600 hover:bg-gray-50'"
              @click="grouping = key"
            >
              {{ $t(`tools.htrTriggers.metric.${key}`) }}
            </button>
          </div>
        </div>
        <p class="text-xs text-gray-500 mb-2">
          {{ $t('tools.htrTriggers.groupedHint', { metric: $t(`tools.htrTriggers.metric.${grouping}`) }) }}
        </p>
        <div class="overflow-x-auto">
          <table class="w-full text-xs tabular-nums">
            <thead>
              <tr class="text-gray-500">
                <th class="p-1 text-left">
                  {{ $t(`tools.htrTriggers.metric.${grouping}`) }}
                </th>
                <th class="p-1 text-right">
                  {{ $t('tools.htrTriggers.share') }}
                </th>
                <th v-for="key in groupedColumns" :key="key" class="p-1 text-right">
                  {{ $t(`tools.htrTriggers.metric.${key}`) }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in groupedRows" :key="r.length" class="border-t border-gray-100">
                <td class="p-1 font-semibold">
                  {{ r.length }}
                </td>
                <td class="p-1 text-right text-gray-500" :title="countTitle(r.count)">
                  <HtrTriggerPercent :share="r.count / trigger.count" />
                </td>
                <td v-for="key in groupedColumns" :key="key" class="p-1 text-right">
                  {{ r.means[key].toFixed(3) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
.htr-trigger-detail-enter-active,
.htr-trigger-detail-leave-active {
  transition: opacity 0.2s ease;
}
.htr-trigger-detail-enter-active .htr-trigger-detail-panel,
.htr-trigger-detail-leave-active .htr-trigger-detail-panel {
  transition: transform 0.2s ease;
}
.htr-trigger-detail-enter-from,
.htr-trigger-detail-leave-to {
  opacity: 0;
}
.htr-trigger-detail-enter-from .htr-trigger-detail-panel,
.htr-trigger-detail-leave-to .htr-trigger-detail-panel {
  transform: translateY(1.5rem) scale(0.98);
}
@media (prefers-reduced-motion: reduce) {
  .htr-trigger-detail-enter-active,
  .htr-trigger-detail-leave-active,
  .htr-trigger-detail-enter-active .htr-trigger-detail-panel,
  .htr-trigger-detail-leave-active .htr-trigger-detail-panel {
    transition: none;
  }
}
</style>
