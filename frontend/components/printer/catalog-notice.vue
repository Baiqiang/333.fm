<script setup lang="ts">
import type { PrinterErrorCode } from '~/utils/printer/source'

defineProps<{
  loading: boolean
  error?: PrinterErrorCode
  empty: boolean
}>()

defineEmits<{ retry: [] }>()
</script>

<template>
  <p v-if="loading" role="status" class="text-sm text-gray-600">
    {{ $t('tools.printer.loadingList') }}
  </p>
  <div v-else-if="error" class="flex flex-wrap items-center gap-2">
    <p role="alert" class="text-sm text-red-600 dark:text-red-400">
      {{ $t(`tools.printer.error.${error}`) }}
    </p>
    <button v-if="error === 'network'" type="button" class="text-sm text-indigo-700 underline dark:text-indigo-300" @click="$emit('retry')">
      {{ $t('tools.printer.retry') }}
    </button>
  </div>
  <p v-else-if="empty" role="status" class="text-sm text-gray-600">
    {{ $t('tools.printer.emptyList') }}
  </p>
</template>
