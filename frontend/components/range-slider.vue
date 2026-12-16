<script setup lang="ts">
const props = defineProps<{
  min: number
  max: number
  step?: number
}>()

const start = defineModel<number>('start', { required: true })
const end = defineModel<number>('end', { required: true })

const track = computed(() => {
  const total = props.max - props.min || 1
  return {
    left: `${((start.value - props.min) / total) * 100}%`,
    right: `${((props.max - end.value) / total) * 100}%`,
  }
})
</script>

<template>
  <div class="range-slider relative h-6 w-full max-w-xl">
    <div class="absolute top-1/2 left-0 right-0 h-1 -translate-y-1/2 bg-gray-200" />
    <div
      class="absolute top-1/2 h-1 -translate-y-1/2 bg-indigo-500"
      :style="track"
    />
    <input
      v-model.number="start"
      type="range"
      class="thumb"
      :min="min"
      :max="max"
      :step="step ?? 1"
    >
    <input
      v-model.number="end"
      type="range"
      class="thumb"
      :min="min"
      :max="max"
      :step="step ?? 1"
    >
  </div>
</template>

<style scoped>
.range-slider .thumb {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  background: transparent;
  pointer-events: none;
  appearance: none;
  -webkit-appearance: none;
}

.range-slider .thumb:focus {
  outline: none;
}

.range-slider .thumb::-webkit-slider-thumb {
  pointer-events: auto;
  appearance: none;
  -webkit-appearance: none;
  height: 16px;
  width: 16px;
  border-radius: 9999px;
  background: #6366f1;
  border: 2px solid #fff;
  box-shadow: 0 1px 3px rgb(0 0 0 / 30%);
  cursor: pointer;
}

.range-slider .thumb::-moz-range-thumb {
  pointer-events: auto;
  height: 16px;
  width: 16px;
  border-radius: 9999px;
  background: #6366f1;
  border: 2px solid #fff;
  box-shadow: 0 1px 3px rgb(0 0 0 / 30%);
  cursor: pointer;
}

.range-slider .thumb::-webkit-slider-runnable-track {
  background: transparent;
}

.range-slider .thumb::-moz-range-track {
  background: transparent;
}
</style>
