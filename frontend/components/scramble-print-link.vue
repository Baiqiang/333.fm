<script setup lang="ts">
import type { Competition, Scramble } from '~/utils/competition'
import { scramblePrinterHref } from '~/utils/printer/source'

const props = defineProps<{
  scramble: string
  source?: string
  title?: string
  competition?: Competition
  attempt?: Pick<Scramble, 'number' | 'roundNumber'>
}>()

const href = computed(() => scramblePrinterHref(props.scramble, props))
</script>

<template>
  <div v-if="href" class="flex shrink-0 justify-end max-sm:basis-full max-sm:pb-1 sm:ml-auto sm:h-lh sm:items-center sm:pl-6">
    <NuxtLink
      :to="href"
      target="_blank"
      rel="noopener noreferrer"
      :aria-label="$t('tools.printer.openScramble')"
      :title="$t('tools.printer.openScramble')"
      class="inline-flex items-center gap-1 border border-indigo-400 px-1.5 py-0.5 text-xs font-normal text-indigo-500 hover:border-indigo-500 hover:text-indigo-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-400 dark:border-indigo-400 dark:text-indigo-300 dark:hover:text-indigo-200 dark:hover:bg-indigo-950"
    >
      <Icon name="mdi:printer-outline" class="size-3.5" aria-hidden="true" />
      {{ $t('tools.printer.output.print') }}
    </NuxtLink>
  </div>
</template>
