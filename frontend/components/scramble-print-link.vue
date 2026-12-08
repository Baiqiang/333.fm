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
  <NuxtLink
    v-if="href"
    :to="href"
    target="_blank"
    rel="noopener noreferrer"
    :aria-label="$t('tools.printer.openScramble')"
    :title="$t('tools.printer.openScramble')"
    class="inline-flex size-7 shrink-0 items-center justify-center text-gray-500 hover:text-indigo-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-400 dark:text-gray-400 dark:hover:text-indigo-300"
  >
    <Icon name="mdi:printer-outline" class="size-4" aria-hidden="true" />
  </NuxtLink>
</template>
