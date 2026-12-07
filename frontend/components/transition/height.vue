<script setup lang="ts">
const props = withDefaults(defineProps<{ duration?: number }>(), { duration: 150 })

const BOX = ['height', 'paddingTop', 'paddingBottom', 'marginTop', 'marginBottom'] as const

/** Animate between the element's natural box (measured now) and a collapsed one. */
function animate(el: Element, done: () => void, opening: boolean) {
  const e = el as HTMLElement
  const computed = getComputedStyle(e)
  const open = Object.fromEntries(BOX.map(p => [p, p === 'height' ? `${e.getBoundingClientRect().height}px` : computed[p]]))
  const apply = (state: 'open' | 'closed') => {
    for (const p of BOX)
      e.style[p] = state === 'open' ? open[p] : '0px'
    e.style.opacity = state === 'open' ? '1' : '0'
  }
  e.style.overflow = 'hidden'
  apply(opening ? 'closed' : 'open')
  void e.offsetHeight
  e.style.transition = `all ${props.duration}ms ease-in-out`
  apply(opening ? 'open' : 'closed')
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const finish = () => {
    controller.abort()
    clearTimeout(timer)
    done()
  }
  timer = setTimeout(finish, props.duration + 50)
  e.addEventListener('transitionend', event => event.target === e && event.propertyName === 'height' && finish(), { signal: controller.signal })
}

function reset(el: Element) {
  const style = (el as HTMLElement).style
  for (const p of [...BOX, 'opacity', 'overflow', 'transition'] as const)
    style[p] = ''
}
</script>

<template>
  <Transition
    :css="false"
    @enter="(el, done) => animate(el, done, true)"
    @after-enter="reset"
    @leave="(el, done) => animate(el, done, false)"
    @after-leave="reset"
  >
    <slot />
  </Transition>
</template>
