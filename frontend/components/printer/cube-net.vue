<script setup lang="ts">
import type { CubeFace } from '~/utils/cube'

defineProps<{ facelets: string }>()

const colors = useCubeColors()

// insertionfinder orders the facelets U, D, R, L, F, B.
const offsets = [[3, 0], [3, 6], [6, 3], [0, 3], [3, 3], [9, 3]]
const stickers = offsets.flatMap(([x, y]) => Array.from({ length: 9 }, (_, i) => ({
  x: 1 + (x + i % 3) * 10,
  y: 1 + (y + Math.floor(i / 3)) * 10,
})))
</script>

<template>
  <svg viewBox="0 0 122 92" aria-hidden="true">
    <rect
      v-for="({ x, y }, i) in stickers"
      :key="i"
      :x="x"
      :y="y"
      width="10"
      height="10"
      :fill="colors[facelets[i] as CubeFace]"
      stroke="#111"
      stroke-width="0.65"
    />
  </svg>
</template>
