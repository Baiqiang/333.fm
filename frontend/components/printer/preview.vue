<script setup lang="ts">
import type { PrinterSheetContent, SheetSettings } from '~/utils/printer/paper'
import { a4, paperDimensions, pixelsPerMm } from '~/utils/printer/paper'

const props = defineProps<{
  sheet?: PrinterSheetContent
  settings: SheetSettings
}>()

const stage = ref<HTMLElement>()
const content = ref<HTMLElement>()
const { width: stageWidth } = useElementSize(stage)
const { width: paperWidth, height: paperHeight } = useElementSize(content, undefined, { box: 'border-box' })

const size = computed(() => {
  const paper = a4[props.settings.orientation]
  const width = props.sheet && paperWidth.value ? paperWidth.value : paper.width * pixelsPerMm
  const defaultHeight = props.settings.mode === 'slip' ? 60 : paper.height
  const height = props.sheet && paperHeight.value ? paperHeight.value : defaultHeight * pixelsPerMm
  const scale = stageWidth.value ? Math.min(1, stageWidth.value / width) : 1
  return { width, height, scale }
})
</script>

<template>
  <div ref="stage" class="bg-gray-100 p-3 sm:p-5 flex justify-center">
    <div
      class="bg-white relative overflow-hidden max-w-full"
      :class="sheet ? 'shadow-md' : 'border border-dashed border-gray-300'"
      :style="{ width: `${size.width * size.scale}px`, aspectRatio: `${size.width} / ${size.height}` }"
    >
      <div
        v-if="sheet"
        ref="content"
        class="absolute top-0 left-0 w-max origin-top-left"
        :style="{ ...paperDimensions(settings), transform: `scale(${size.scale})` }"
      >
        <PrinterPaperSheet :sheet="sheet" :settings="settings" />
      </div>
      <div v-else class="absolute inset-0 grid place-content-center justify-items-center gap-3 p-3 text-center text-sm text-gray-600">
        <Icon name="mdi:file-outline" class="size-8 text-gray-400" aria-hidden="true" />
        {{ $t('tools.printer.emptyPreview') }}
      </div>
    </div>
  </div>
</template>
