<script setup lang="ts">
import type { PrinterSheetContent, SheetSettings } from '~/utils/printer/paper'

defineProps<{
  sheets: PrinterSheetContent[]
  settings: SheetSettings
}>()

const pages = useTemplateRef('pages')
const root = computed(() => pages.value?.root)
defineExpose({ root })
</script>

<template>
  <Teleport to="body">
    <PrinterPages ref="pages" class="printer-output" :sheets="sheets" :settings="settings" aria-hidden="true" />
  </Teleport>
</template>

<style>
.printer-output {
  position: fixed;
  top: 0;
  left: -100000px;
  width: max-content;
  pointer-events: none;
}

@page printer-landscape {
  size: A4 landscape;
  margin: 0;
}

@page printer-portrait {
  size: A4 portrait;
  margin: 0;
}

@media print {
  html:has(> body > .printer-output),
  body:has(> .printer-output) {
    display: block !important;
    margin: 0 !important;
    padding: 0 !important;
    min-height: 0 !important;
    height: auto !important;
    background: white !important;
    overflow: visible !important;
  }

  body:has(> .printer-output) > :not(.printer-output) {
    display: none !important;
  }

  html:has(> body > .printer-output[data-orientation="landscape"]) {
    page: printer-landscape;
  }

  html:has(> body > .printer-output[data-orientation="portrait"]) {
    page: printer-portrait;
  }

  .printer-output {
    position: static;
    width: 100%;
  }

  .printer-output > .printer-page {
    width: 100%;
    height: calc(100vh - 1px);
    break-inside: avoid;
  }

  .printer-output > .printer-page + .printer-page {
    break-before: page;
  }
}
</style>
