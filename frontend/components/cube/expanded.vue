<script setup lang="ts">
import type { Group } from 'two.js/src/group'
import type { Path } from 'two.js/src/path'
import type { Rectangle } from 'two.js/src/shapes/rectangle'
import type { CubeFace } from '~/utils/cube'
import { Algorithm, Cube } from 'insertionfinder'
import Two from 'two.js'

const props = defineProps<{
  moves?: string
  cubieCube?: {
    corners: number[]
    edges: number[]
    placement: number
  }
  best?: boolean
  /**
   * Center orientation (clockwise quarter turns) per face in order U, D, R, L, F, B; `null` hides the arrow.
   * Arrows are measured without rotations, so the net is drawn without rotations too.
   */
  centers?: (number | null)[]
}>()

const cubeElement = ref<HTMLElement>()

const facelet = computed(() => {
  if (props.cubieCube)
    return Cube.fromCubieCube(props.cubieCube.corners, props.cubieCube.edges, props.cubieCube.placement).toFaceletString()
  try {
    const cube = new Cube()
    const algorithm = new Algorithm(removeComment(props.moves || ''))
    if (props.centers)
      algorithm.clearFlags(0)
    cube.twist(algorithm)
    if (props.best) {
      // cube = cube.getBestPlacement()
    }
    return cube.toFaceletString()
  }
  catch (e) {
    return ''
  }
})
const colors = useCubeColors()
let two: Two
let group: Group
const rects: Rectangle[] = []
const arrows: Path[] = []
let scale = 1
function setSize() {
  const dom = cubeElement.value!
  if (!dom || dom.clientWidth === 0)
    return
  scale = scale * dom.clientWidth / two.width
  two.width = dom.clientWidth
  two.height = dom.clientWidth * 3 / 4
  group.scale = scale
  two.update()
}
function init() {
  const dom = cubeElement.value!
  two.width = dom.clientWidth
  setSize()
  const rectSize = (two.width - 13) / 12 + 1
  for (let i = 0; i < 54; i++) {
    let x = i % 3
    let y = Math.floor(i / 3) % 3
    if (i < 18) {
      x += 3
      if (i >= 9)
        y += 6
    }
    else {
      x += Math.floor(i / 9) % 3 * 3
      if (i >= 45)
        x += 3
      y += 3
    }

    const rect = two.makeRectangle(x * rectSize + rectSize / 2, y * rectSize + rectSize / 2, rectSize, rectSize)
    rect.fill = colors.value[facelet.value[i] as CubeFace]
    rect.stroke = 'black'
    group.add(rect)
    rects.push(rect)
  }
  for (let face = 0; face < 6; face++) {
    const center = rects[face * 9 + 4]
    arrows.push(makeArrow(center.position.x, center.position.y, rectSize))
  }
  updateArrows()
  group.position.set(0, 0)
  two.update()
  window.addEventListener('resize', setSize)
}
function makeArrow(x: number, y: number, size: number) {
  const s = size / 100
  const arrow = two.makePath(
    0,
    -36 * s,
    28 * s,
    -4 * s,
    10 * s,
    -4 * s,
    10 * s,
    34 * s,
    -10 * s,
    34 * s,
    -10 * s,
    -4 * s,
    -28 * s,
    -4 * s,
  )
  arrow.position.set(x, y)
  arrow.fill = 'black'
  arrow.stroke = 'white'
  arrow.linewidth = 1.5
  group.add(arrow)
  return arrow
}
function updateArrows() {
  arrows.forEach((arrow, face) => {
    const orientation = props.centers?.[face]
    arrow.visible = orientation !== undefined && orientation !== null
    arrow.rotation = (orientation ?? 0) * Math.PI / 2
  })
}
watch([facelet, colors, () => props.centers], () => {
  if (!group || rects.length < facelet.value.length)
    return
  for (let i = 0; i < facelet.value.length; i++)
    rects[i].fill = colors.value[facelet.value[i] as CubeFace]
  updateArrows()
  two.update()
})
onMounted(async () => {
  const dom = cubeElement.value!
  // add events to detect if dom is visible
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        init()
        observer.disconnect()
      }
    })
  }, {
    root: null,
  })
  observer.observe(dom)
  two = new Two({
    type: Two.Types.canvas,
    width: dom.clientWidth,
    height: dom.clientWidth * 3 / 4,
  }).appendTo(dom)
  group = two.makeGroup()
})
</script>

<template>
  <div ref="cubeElement" class="max-w-xs" />
</template>
