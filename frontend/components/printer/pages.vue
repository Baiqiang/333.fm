<script setup lang="ts">
import type { PrinterSheetContent, SheetSettings } from '~/utils/printer/paper'
import { a4, paperDimensions, pixelsPerMm, slipPageCounts, slipSeparatorMm } from '~/utils/printer/paper'

const props = defineProps<{
  sheets: PrinterSheetContent[]
  settings: SheetSettings
  compactSlip?: boolean
  activeKey?: string
}>()

const root = ref<HTMLElement>()
defineExpose({ root })

const slipsPerPage = 6
const useSixSlips = computed(() => props.settings.mode === 'slip' && props.settings.sixSlipsPerPage && props.sheets.length > 1)
const slipColumns = computed(() => props.settings.orientation === 'portrait' ? 1 : 2)
const slipRows = computed(() => slipsPerPage / slipColumns.value)
const bottomAligned = computed(() => props.settings.corner.startsWith('bottom'))
const slipCounts = shallowRef<number[]>([])
const pages = computed(() => {
  if (!props.sheets.length)
    return []

  if (props.settings.mode !== 'slip')
    return props.sheets.map(sheet => [sheet])

  if (useSixSlips.value) {
    return Array.from({ length: Math.ceil(props.sheets.length / slipsPerPage) }, (_, index) => {
      const start = index * slipsPerPage
      return props.sheets.slice(start, start + slipsPerPage)
    })
  }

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

function fitSlip(slot: HTMLElement) {
  const paper = slot.querySelector<HTMLElement>('[data-printer-paper]')
  if (!paper)
    return

  // Measure before the preview and slot transforms, leaving room for print rounding.
  const { width: slotWidth, height: slotHeight } = getComputedStyle(slot)
  const { width, height } = getComputedStyle(paper)
  const scale = Math.min(
    1,
    (Number.parseFloat(slotWidth) - 1) / Number.parseFloat(width),
    (Number.parseFloat(slotHeight) - 1) / Number.parseFloat(height),
  )
  slot.style.setProperty('--printer-slip-scale', String(scale))
}

watch([root, pages, () => props.settings.orientation], ([root, , orientation], _, onCleanup) => {
  if (!root || props.settings.mode !== 'slip' || props.sheets.length < 2)
    return

  const papers = Array.from(root.querySelectorAll<HTMLElement>('[data-printer-paper]'))
  const slots = Array.from(root.querySelectorAll<HTMLElement>('.printer-slip'))
  const pageHeight = a4[orientation].height * pixelsPerMm - 1
  function paginate() {
    const heights = papers.map(paper => Number.parseFloat(getComputedStyle(paper).height))
    const counts = slipPageCounts(heights, pageHeight, slipSeparatorMm * pixelsPerMm)
    if (counts.join() !== slipCounts.value.join())
      slipCounts.value = counts
  }
  const resize = useSixSlips.value ? () => slots.forEach(fitSlip) : paginate
  const observer = new ResizeObserver(resize)
  papers.forEach(paper => observer.observe(paper, { box: 'border-box' }))
  slots.forEach(slot => observer.observe(slot))
  onCleanup(() => observer.disconnect())
  resize()
}, { flush: 'post' })
</script>

<template>
  <div
    ref="root"
    class="printer-pages"
    :data-mode="settings.mode"
    :data-orientation="settings.orientation"
    :data-corner="settings.corner"
    :data-inverted="settings.inverted"
    :data-compact-slip="compactSlip || undefined"
    :style="{
      ...paperDimensions(settings),
      '--printer-cut-gap': `${slipSeparatorMm}mm`,
      '--printer-slip-columns': slipColumns,
      '--printer-slip-rows': slipRows,
    }"
  >
    <div v-for="(page, index) in pages" :key="index" class="printer-page" :data-six-slips="useSixSlips || undefined">
      <template v-if="useSixSlips">
        <div v-for="sheet in page" :key="sheet.key" class="printer-slip">
          <PrinterPaperSheet
            :sheet="sheet"
            :settings="settings"
            :data-sheet-key="sheet.key"
            :data-preview-active="sheet.key === activeKey || undefined"
          />
        </div>
        <div v-if="slipColumns > 1 && page.length > 1" class="printer-grid-cut printer-grid-cut-column" />
        <div
          v-for="row in Math.ceil(page.length / slipColumns) - 1"
          :key="row"
          class="printer-grid-cut printer-grid-cut-row"
          :style="{ '--printer-slip-cut-row': bottomAligned ? slipRows - Math.ceil(page.length / slipColumns) + row : row }"
        />
      </template>
      <template v-else>
        <template v-for="(sheet, sheetIndex) in page" :key="sheet.key">
          <div v-if="sheetIndex" class="printer-cut" />
          <PrinterPaperSheet
            :sheet="sheet"
            :settings="settings"
            :data-sheet-key="sheet.key"
            :data-preview-active="sheet.key === activeKey || undefined"
          />
        </template>
      </template>
    </div>
  </div>
</template>

<style>
.printer-page {
  display: flex;
  flex-direction: column;
  align-items: var(--printer-align-x, flex-start);
  justify-content: var(--printer-align-y, flex-start);
  width: var(--printer-width);
  height: var(--printer-height);
  overflow: hidden;
  color: #111;
  background: #fff;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.printer-pages[data-compact-slip] .printer-page {
  width: max-content;
  height: auto;
}

.printer-pages[data-corner$="right"] {
  --printer-align-x: flex-end;
  --printer-origin-x: right;
}

.printer-pages[data-corner^="bottom"] {
  --printer-align-y: flex-end;
  --printer-origin-y: bottom;
}

.printer-pages[data-inverted="true"] .printer-page {
  color: #fff;
  background: #111;
}

.printer-pages:not([data-mode="slip"]) .printer-page > [data-printer-paper] {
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

.printer-page[data-six-slips] {
  --printer-slip-row-height: calc((100% - (var(--printer-slip-rows) - 1) * var(--printer-cut-gap)) / var(--printer-slip-rows));
  position: relative;
  display: grid;
  grid-template-columns: repeat(var(--printer-slip-columns), minmax(0, 1fr));
  grid-auto-rows: var(--printer-slip-row-height);
  align-content: var(--printer-align-y, start);
  align-items: stretch;
  justify-content: stretch;
  gap: var(--printer-cut-gap);
}

.printer-slip {
  display: flex;
  flex-direction: column;
  align-items: var(--printer-align-x, flex-start);
  justify-content: var(--printer-align-y, flex-start);
}

.printer-pages[data-orientation="landscape"][data-corner$="right"] .printer-slip:nth-child(odd):not(:has(+ .printer-slip)) {
  grid-column: 2;
}

.printer-slip > [data-printer-paper] {
  transform: scale(var(--printer-slip-scale, 1));
  transform-origin: var(--printer-origin-x, left) var(--printer-origin-y, top);
}

.printer-grid-cut {
  position: absolute;
}

.printer-grid-cut-column {
  inset: 0 auto 0 50%;
  border-left: .2mm dashed currentColor;
}

.printer-grid-cut-row {
  inset-inline: 0;
  top: calc(var(--printer-slip-cut-row) * (var(--printer-slip-row-height) + var(--printer-cut-gap)) - var(--printer-cut-gap) / 2);
  border-top: .2mm dashed currentColor;
}
</style>
