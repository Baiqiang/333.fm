<script setup lang="ts">
import type { PrinterSheetContent, SheetSettings } from '~/utils/printer/paper'
import { a4, pixelsPerMm } from '~/utils/printer/paper'

const props = defineProps<{
  sheets: PrinterSheetContent[]
  settings: SheetSettings
  activeKey?: string
  hasSource: boolean
}>()

const stage = useTemplateRef<HTMLElement>('stage')
const content = useTemplateRef<HTMLElement>('content')
const stageWidth = shallowRef(0)
const contentSize = shallowRef<DOMRectReadOnly>()

watchEffect((onCleanup) => {
  const stageElement = stage.value
  const contentElement = content.value
  if (!stageElement || !contentElement)
    return

  // The observer returns layout sizes before the preview transform.
  const observer = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      if (target === stageElement)
        stageWidth.value = contentRect.width
      else
        contentSize.value = contentRect
    }
  })
  observer.observe(stageElement)
  observer.observe(contentElement)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })

const size = computed(() => {
  const paper = a4[props.settings.orientation]
  const width = contentSize.value?.width || paper.width * pixelsPerMm
  const defaultHeight = props.settings.mode === 'slip' && props.sheets.length <= 1 ? 60 : paper.height
  const height = contentSize.value?.height || defaultHeight * pixelsPerMm
  const scale = stageWidth.value ? Math.min(1, stageWidth.value / width) : 1
  return { width: width * scale, height: height * scale, scale }
})

function scrollToSlip(key: string) {
  content.value?.querySelector(`[data-sheet-key="${CSS.escape(key)}"]`)
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

defineExpose({ scrollToSlip })
</script>

<template>
  <div ref="stage" class="bg-gray-100 p-3 sm:p-5 flex justify-center">
    <div
      class="relative overflow-clip max-w-full"
      :class="sheets.length ? '' : 'bg-white border border-dashed border-gray-300'"
      :style="{ width: `${size.width}px`, height: `${size.height}px` }"
    >
      <div
        ref="content"
        class="absolute top-0 left-0 w-max origin-top-left"
        :style="{ transform: `scale(${size.scale})` }"
      >
        <PrinterPages
          v-if="sheets.length"
          class="grid gap-4"
          :sheets="sheets"
          :settings="settings"
          :compact-slip="settings.mode === 'slip' && sheets.length === 1"
          :active-key="activeKey"
        />
      </div>
      <div v-if="!sheets.length" class="absolute inset-0 grid place-content-center justify-items-center gap-3 p-3 text-center text-sm text-gray-600">
        <Icon name="mdi:file-outline" class="size-8 text-gray-400" aria-hidden="true" />
        {{ $t(hasSource ? 'tools.printer.emptySelection' : 'tools.printer.emptyPreview') }}
      </div>
    </div>
  </div>
</template>

<style scoped>
:deep([data-preview-active]) {
  outline: 2px solid var(--color-indigo-400);
  outline-offset: -2px;
  scroll-margin-block: 1rem;
}
</style>
