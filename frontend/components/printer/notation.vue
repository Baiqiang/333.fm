<script setup lang="ts">
import { measurePaperText } from '~/utils/printer/paper'

const props = defineProps<{
  notation: string
  fontSize: number
  fontWeight: number
}>()

const emit = defineEmits<{ measure: [width: number] }>()
const line = ref<HTMLElement>()
const ratio = ref(1)

function measure() {
  if (!line.value)
    return

  const { fontFamily } = getComputedStyle(line.value)
  const { notation, fontSize, fontWeight } = props
  const width = measurePaperText(notation, `${fontWeight} ${fontSize}pt ${fontFamily}`)
  ratio.value = width ? fontSize * 96 / (72 * width) : 1
  emit('measure', width)
}

watchEffect(measure, { flush: 'post' })
onMounted(() => {
  void document.fonts.ready.then(measure)
})
</script>

<template>
  <p ref="line" class="notation" :style="{ 'font-size': `${fontSize}pt`, 'font-weight': fontWeight, '--notation-ratio': ratio }">
    <span>{{ notation }}</span>
  </p>
</template>

<style scoped>
.notation {
  container-type: inline-size;
  min-width: 0;
  /* Leave room for glyph edges even when the page margin is zero. */
  padding-inline: 1.5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  white-space: nowrap;
}

.notation > span {
  display: block;
  font-size: min(1em, calc((100cqw - 1px) * var(--notation-ratio)));
}
</style>
