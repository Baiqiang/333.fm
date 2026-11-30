<script setup lang="ts">
const props = defineProps<{
  trigger: string
}>()

type Vec3 = [number, number, number]

const COLORS = { R: '#ef4444', L: '#ef4444', F: '#22c55e', B: '#22c55e' }
const HALF = 1.5
const STICKER = 0.42

/** Isometric view from the UFR corner: x = R, y = U, z = F. */
function project([x, y, z]: Vec3) {
  return `${((x - z) * Math.sqrt(3) / 2).toFixed(3)},${((x + z) / 2 - y).toFixed(3)}`
}

function square(center: Vec3, normal: Vec3, size: number) {
  const [a, b] = [0, 1, 2].filter(i => normal[i] === 0)
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => {
    const p = [...center] as Vec3
    p[a] += u * size
    p[b] += v * size
    return project(p)
  }).join(' ')
}

const faces = [
  { normal: [0, 1, 0] as Vec3, class: 'fill-gray-200 dark:fill-gray-400' },
  { normal: [0, 0, 1] as Vec3, class: 'fill-gray-300 dark:fill-gray-500' },
  { normal: [1, 0, 0] as Vec3, class: 'fill-gray-400 dark:fill-gray-600' },
].map(f => ({ ...f, points: square(f.normal.map(v => v * HALF) as Vec3, f.normal, HALF) }))

const stickers = computed(() => getHTRTriggerStickers(props.trigger).map(s => ({
  color: COLORS[s.color],
  back: s.normal.some(v => v < 0),
  points: square(s.position.map((v, i) => v + s.normal[i] / 2) as Vec3, s.normal, STICKER),
})))
</script>

<template>
  <svg viewBox="-2.7 -3.1 5.4 6.2" class="block">
    <polygon
      v-for="s in stickers.filter(s => s.back)"
      :key="s.points"
      :points="s.points"
      :fill="s.color"
    />
    <polygon
      v-for="f in faces"
      :key="f.points"
      :points="f.points"
      :class="f.class"
      fill-opacity="0.5"
    />
    <polygon
      v-for="s in stickers.filter(s => !s.back)"
      :key="s.points"
      :points="s.points"
      :fill="s.color"
      stroke="rgba(0,0,0,0.15)"
      stroke-width="0.03"
    />
  </svg>
</template>
