<script setup lang="ts">
import type { PrinterSheetContent, SheetSettings } from '~/utils/printer/paper'
import { a4, measurePaperText, pixelsPerMm } from '~/utils/printer/paper'

const props = defineProps<{
  sheet: PrinterSheetContent
  settings: SheetSettings
}>()

const title = ref<HTMLElement>()
const notationWidth = ref(0)
const slipWidth = ref<number>()
const boxGap = 2.5

const styles = computed(() => ({
  '--slip-width': slipWidth.value ? `${slipWidth.value}mm` : undefined,
  '--title-size': `${props.settings.titleFontSize}pt`,
  '--diagram-width': `${props.settings.diagramWidth}mm`,
  '--box-size': `${props.settings.writingBoxSize}mm`,
  '--box-gap': `${boxGap}mm`,
}))

function fitSlip() {
  if (props.settings.mode !== 'slip')
    return

  const { titleFontSize, margin, diagramWidth, writingBoxes, writingBoxSize, writingBoxPosition, orientation } = props.settings
  let titleWidth = 0
  if (title.value) {
    const { fontWeight, fontFamily } = getComputedStyle(title.value)
    titleWidth = measurePaperText(props.sheet.title, `${fontWeight} ${titleFontSize}pt ${fontFamily}`)
  }
  const boxesWidth = (writingBoxes * writingBoxSize - Math.max(0, writingBoxes - 1) * 0.3
    + (writingBoxes === 4 ? 2.3 : 0)) * pixelsPerMm
  const boxesBesideImage = writingBoxPosition.startsWith('beside-image')
  const diagramRow = diagramWidth * pixelsPerMm
    + (boxesBesideImage && boxesWidth ? boxGap * pixelsPerMm + boxesWidth : 0)
  const contentWidth = Math.max(notationWidth.value + 4, titleWidth + 2, boxesWidth + 1, diagramRow + 2)
  slipWidth.value = Math.min(a4[orientation].width, contentWidth / pixelsPerMm + margin * 2)
}

watchEffect(fitSlip, { flush: 'post' })
onMounted(() => {
  void document.fonts.ready.then(fitSlip)
})
</script>

<template>
  <PrinterExamSheet v-if="settings.mode === 'exam'" :title="settings.showTitle ? sheet.title : undefined" :scramble="sheet" />
  <article
    v-else
    data-printer-paper
    class="paper"
    :data-mode="settings.mode"
    :data-corner="settings.corner"
    :data-inverted="settings.inverted"
    :style="styles"
  >
    <div
      class="content"
      :data-notation-position="settings.notationPosition"
      :data-box-position="settings.writingBoxes ? settings.writingBoxPosition : undefined"
    >
      <PrinterNotation
        class="paper-notation"
        :notation="sheet.notation"
        :font-size="settings.notationFontSize"
        :font-weight="settings.notationBold ? 700 : 400"
        @measure="notationWidth = $event"
      />
      <div class="cube-diagram">
        <PrinterCubeNet :facelets="sheet.facelets" />
      </div>
      <h3 v-if="settings.showTitle" ref="title" class="title">
        {{ sheet.title }}
      </h3>
      <div
        v-if="settings.writingBoxes"
        class="writing-boxes"
        :data-count="settings.writingBoxes"
        aria-hidden="true"
      >
        <span v-for="index in settings.writingBoxes" :key="index" />
      </div>
    </div>
  </article>
</template>

<style scoped>
.paper {
  box-sizing: border-box;
  display: flex;
  flex: none;
  flex-direction: column;
  width: var(--printer-width);
  height: var(--printer-height);
  padding: var(--printer-margin);
  overflow: hidden;
  color: #111;
  background: #fff;
  text-align: left;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.paper[data-mode="slip"] {
  width: var(--slip-width, var(--printer-width));
  height: auto;
}

.paper[data-inverted="true"] {
  background: #111;
  color: #fff;
}

.paper[data-corner$="right"] {
  text-align: right;
}

.paper[data-corner^="bottom"] {
  justify-content: flex-end;
}

.content {
  --notation-rows: "notation";
  --diagram-row: "diagram";
  --footer-rows: "title" "boxes";
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: var(--notation-rows) var(--diagram-row) var(--footer-rows);
  width: 100%;
}

.content[data-notation-position="below-image"] {
  grid-template-areas: var(--diagram-row) var(--notation-rows) var(--footer-rows);
}

.content[data-box-position="below-notation"] {
  --notation-rows: "notation" "boxes";
  --footer-rows: "title";
}

.content[data-box-position^="beside-image"] {
  --notation-rows: "notation notation";
  --diagram-row: "diagram boxes";
  --footer-rows: "title title";
  grid-template-columns: var(--diagram-width) minmax(0, 1fr);
  column-gap: var(--box-gap);
}

.paper[data-corner$="right"] .content[data-box-position^="beside-image"] {
  --diagram-row: "boxes diagram";
  grid-template-columns: minmax(0, 1fr) var(--diagram-width);
}

.paper-notation {
  grid-area: notation;
  margin: 0 0 2.5mm;
  line-height: 1.36;
}

.content[data-notation-position="below-image"] .paper-notation {
  margin: 2.5mm 0 0;
}

.cube-diagram {
  /* Keep grid alignment on the wrapper when html2canvas clones the SVG. */
  grid-area: diagram;
  align-self: start;
  width: var(--diagram-width);
}

.cube-diagram svg {
  display: block;
  width: 100%;
  height: auto;
}

.title {
  grid-area: title;
  min-width: 0;
  margin: 1.5mm 0 0;
  font-size: var(--title-size);
  font-weight: 600;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.paper[data-corner$="right"] :is(.cube-diagram, .writing-boxes) {
  justify-self: end;
}

.writing-boxes {
  grid-area: boxes;
  display: flex;
  width: max-content;
  margin-block-start: 2.5mm;
}

.content[data-box-position="below-notation"] .writing-boxes {
  margin-block: 0 2.5mm;
}

.content[data-notation-position="below-image"][data-box-position="below-notation"] .writing-boxes {
  margin-block: 2.5mm 0;
}

.content[data-box-position^="beside-image"] .writing-boxes {
  align-self: start;
  margin-block-start: 0;
}

.content[data-box-position="beside-image-centered"] :is(.cube-diagram, .writing-boxes) {
  align-self: center;
}

.writing-boxes span {
  flex: none;
  width: var(--box-size);
  height: var(--box-size);
  border: .3mm solid currentColor;
}

.writing-boxes span + span {
  margin-inline-start: -.3mm;
}

.writing-boxes[data-count="4"] span:nth-child(2) {
  margin-inline-start: 2mm;
}
</style>
