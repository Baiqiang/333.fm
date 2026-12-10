<script setup lang="ts">
import type { CubeColors, CubeColorScheme, CubeFace } from '~/utils/cube'

const custom = usePreference('cubeColors', {})
const colors = useCubeColors()
const schemes = Object.keys(CUBE_COLOR_SCHEMES) as CubeColorScheme[]
const activeScheme = computed(() => schemes.find(scheme =>
  CUBE_FACES.every(face => CUBE_COLOR_SCHEMES[scheme][face] === colors.value[face])))

function save(next: CubeColors) {
  custom.value = Object.fromEntries(CUBE_FACES.filter(face => next[face] !== FACE_COLORS[face]).map(face => [face, next[face]]))
}

function setColor(face: CubeFace, event: Event) {
  save({ ...colors.value, [face]: (event.target as HTMLInputElement).value.toLowerCase() })
}

function parseHex(value: string) {
  const hex = value.trim().replace(/^#/, '').toLowerCase()
  if (/^[\da-f]{6}$/.test(hex))
    return `#${hex}`
  if (/^[\da-f]{3}$/.test(hex))
    return `#${[...hex].map(c => c + c).join('')}`
  return null
}

function setHex(face: CubeFace, event: Event) {
  const input = event.target as HTMLInputElement
  const color = parseHex(input.value)
  if (color && color !== colors.value[face])
    save({ ...colors.value, [face]: color })
  input.value = color ?? colors.value[face]
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap gap-2">
      <button
        v-for="scheme in schemes"
        :key="scheme"
        class="flex items-center gap-2 px-3 py-2 border-2 bg-white transition-all duration-200 ease-in-out"
        :class="activeScheme === scheme ? 'border-indigo-500' : 'border-gray-200 hover:border-gray-300'"
        @click="save(CUBE_COLOR_SCHEMES[scheme])"
      >
        <span class="flex">
          <span
            v-for="face in CUBE_FACES"
            :key="face"
            class="w-3 h-3 border border-gray-300"
            :style="{ backgroundColor: CUBE_COLOR_SCHEMES[scheme][face] }"
          />
        </span>
        <span class="text-sm font-medium">{{ $t(`settings.cubeColorSchemes.${scheme}`) }}</span>
      </button>
    </div>
    <div class="flex flex-col sm:flex-row gap-4">
      <div class="grid grid-cols-2 gap-x-6 gap-y-2 content-start">
        <div
          v-for="face in CUBE_FACES"
          :key="face"
          class="flex items-center gap-2"
        >
          <input
            type="color"
            :value="colors[face]"
            :aria-label="$t(`settings.cubeColorFaces.${face}`)"
            class="w-8 h-8 p-0 border border-gray-300 cursor-pointer bg-transparent"
            @change="setColor(face, $event)"
          >
          <input
            type="text"
            :value="colors[face]"
            maxlength="7"
            spellcheck="false"
            :aria-label="$t(`settings.cubeColorFaces.${face}`)"
            class="w-20 px-1 py-1 text-sm font-mono shadow-sm border-gray-300 focus:ring-2 focus:border-indigo-300 focus:ring-indigo-200/50"
            @change="setHex(face, $event)"
            @keydown.enter="($event.target as HTMLInputElement).blur()"
          >
          <span class="font-mono font-medium">{{ face }}</span>
          <span class="text-sm text-gray-500">{{ $t(`settings.cubeColorFaces.${face}`) }}</span>
        </div>
      </div>
      <CubeExpanded moves="" class="w-full sm:w-60" />
    </div>
  </div>
</template>
