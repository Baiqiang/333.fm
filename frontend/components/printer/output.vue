<script setup lang="ts">
import type { PrinterSheetContent, SheetSettings } from '~/utils/printer/paper'
import { a4, paperDimensions, pixelsPerMm, slipPageCounts, slipSeparatorMm } from '~/utils/printer/paper'

const props = defineProps<{
  sheets: PrinterSheetContent[]
  settings: SheetSettings
}>()

const root = ref<HTMLElement>()
defineExpose({ root })

const slipCounts = shallowRef<number[]>([])
const pages = computed(() => {
  if (props.settings.mode !== 'slip')
    return props.sheets.map(sheet => [sheet])

  const counts = slipCounts.value.reduce((sum, count) => sum + count, 0) === props.sheets.length
    ? slipCounts.value
    : [props.sheets.length]
  let start = 0
  return counts.map((count) => {
    const page = props.sheets.slice(start, start + count)
    start += count
    return page
  })
})

watchEffect((onCleanup) => {
  if (!root.value || props.settings.mode !== 'slip' || !pages.value.length)
    return

  const papers = Array.from(root.value.querySelectorAll<HTMLElement>('[data-printer-paper]'))
  const pageHeight = a4[props.settings.orientation].height * pixelsPerMm - 1
  function paginate() {
    const heights = papers.map(paper => paper.getBoundingClientRect().height)
    const counts = slipPageCounts(heights, pageHeight, slipSeparatorMm * pixelsPerMm)
    if (counts.join() !== slipCounts.value.join())
      slipCounts.value = counts
  }
  const observer = new ResizeObserver(paginate)
  papers.forEach(paper => observer.observe(paper))
  onCleanup(() => observer.disconnect())
  paginate()
}, { flush: 'post' })
</script>

<template>
  <Teleport to="body">
    <div
      ref="root"
      class="printer-output"
      :data-mode="settings.mode"
      :data-orientation="settings.orientation"
      :data-corner="settings.corner"
      :data-inverted="settings.inverted"
      :style="{ ...paperDimensions(settings), '--printer-cut-gap': `${slipSeparatorMm}mm` }"
      aria-hidden="true"
    >
      <div v-for="(page, index) in pages" :key="index" class="printer-page">
        <template v-for="(sheet, sheetIndex) in page" :key="sheet.key">
          <div v-if="sheetIndex" class="printer-cut" />
          <PrinterPaperSheet :sheet="sheet" :settings="settings" />
        </template>
      </div>
    </div>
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

.printer-page {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: var(--printer-width);
  height: var(--printer-height);
  overflow: hidden;
  color: #111;
  background: #fff;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.printer-output[data-corner$="right"] .printer-page {
  align-items: flex-end;
}

.printer-output[data-corner^="bottom"] .printer-page {
  justify-content: flex-end;
}

.printer-output[data-inverted="true"] .printer-page {
  color: #fff;
  background: #111;
}

.printer-output:not([data-mode="slip"]) .printer-page > [data-printer-paper] {
  height: 100%;
  width: 100%;
}

.printer-cut {
  display: flex;
  flex: none;
  align-items: center;
  width: 100%;
  height: var(--printer-cut-gap);
}

.printer-cut::before {
  content: "";
  width: 100%;
  border-top: .2mm dashed currentColor;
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

  .printer-page + .printer-page {
    break-before: page;
  }
}
</style>
