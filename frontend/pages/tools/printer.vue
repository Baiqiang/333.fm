<script setup lang="ts">
import type { PrinterSheetContent } from '~/utils/printer/paper'
import type { PrinterErrorCode, PrinterImport } from '~/utils/printer/source'
import { competitionName } from '~/utils/competition'
import { defaultSheetSettings, examSheetLayout, normalizeSheetSettings, SHEET_SETTINGS_KEY } from '~/utils/printer/paper'
import { printerImportFromUrl } from '~/utils/printer/source'

const outputActions = [
  { id: 'png', icon: 'mdi:image-multiple' },
  { id: 'pdf', icon: 'mdi:file-pdf-box' },
  { id: 'print', icon: 'mdi:printer-outline' },
] as const
type OutputAction = (typeof outputActions)[number]['id']

const i18n = useI18n()
const { t } = i18n
const route = useRoute()
const sources = usePrinterSources()
const storedSettings = useLocalStorage(SHEET_SETTINGS_KEY, { ...defaultSheetSettings }, { initOnMounted: true })
const settings = ref({ ...defaultSheetSettings })
onMounted(() => {
  settings.value = normalizeSheetSettings(storedSettings.value)
})
watch(settings, value => storedSettings.value = { ...value }, { deep: true })
const effectiveSettings = computed(() => settings.value.mode === 'exam'
  ? { ...settings.value, ...examSheetLayout }
  : settings.value)

useSeoMeta({ title: () => t('tools.printer.title') })

const batch = shallowRef<Awaited<ReturnType<typeof sources.load>>>()
const selected = ref(new Set<string>())
const active = ref('')
const importing = ref<PrinterImport['kind']>()
const importError = ref<PrinterErrorCode>()
const outputError = ref<OutputAction>()
const outputAction = ref<OutputAction>()
const output = useTemplateRef('output')
const initialRequest = computed(() => route.path === '/tools/printer' ? printerImportFromUrl(route.fullPath) : undefined)
const currentEventPath = ref<string>()
let pending: AbortController | undefined

async function load(request: PrinterImport | undefined) {
  pending?.abort()
  pending = undefined
  importing.value = request?.kind
  importError.value = undefined
  outputError.value = undefined
  batch.value = undefined
  selected.value = new Set()
  active.value = ''
  if (!request)
    return

  const controller = new AbortController()
  const { signal } = controller
  pending = controller
  try {
    const next = await sources.load(request, signal)
    if (signal.aborted)
      return
    batch.value = next
    if (request.kind === 'ongoing')
      currentEventPath.value = next.path
    selected.value = new Set(next.target ? [next.target] : next.scrambles.map(item => item.key))
    active.value = next.target ?? next.scrambles[0].key
  }
  catch (error) {
    if (!signal.aborted)
      importError.value = printerErrorCode(error)
  }
  finally {
    if (pending === controller) {
      pending = undefined
      importing.value = undefined
    }
  }
}

onBeforeUnmount(() => pending?.abort())

function attemptLabel(sheet: PrinterSheetContent) {
  if (sheet.roundNumber)
    return t('tools.printer.roundAttempt', { round: sheet.roundNumber, number: sheet.number })
  if (batch.value?.kind === 'endless')
    return t('endless.level', { level: sheet.number })
  return t('tools.printer.scrambleNumber', { number: sheet.number })
}

const batchTitle = computed(() => {
  const value = batch.value
  return value?.competition ? competitionName(value.competition, undefined, i18n) : value?.name
})

const sheets = computed<PrinterSheetContent[]>(() => {
  const value = batch.value
  if (!value)
    return []

  return value.scrambles.map((scramble) => {
    let title = batchTitle.value || t('tools.printer.scrambleNumber', { number: scramble.number })
    if (value.kind === 'endless' && value.competition)
      title = competitionName(value.competition, scramble, i18n)
    else if (value.kind === 'random')
      title = t('tools.printer.randomTitle')
    else if (scramble.roundNumber)
      title = `${title} · R${scramble.roundNumber}-A${scramble.number}`
    else if (value.kind !== 'scramble' && value.kind !== 'finder' && (value.kind !== 'daily' || value.scrambles.length > 1))
      title = `${title} · #${scramble.number}`
    return { ...scramble, title }
  })
})
const preview = computed(() => sheets.value.find(sheet => sheet.key === active.value))
const chosen = computed(() => sheets.value.filter(sheet => selected.value.has(sheet.key)))
const allSelected = computed(() => sheets.value.length === chosen.value.length)
const outputDisabled = computed(() => !chosen.value.length || !!importing.value || !!outputAction.value)

function toggleSheet(key: string) {
  outputError.value = undefined
  if (selected.value.has(key)) {
    selected.value.delete(key)
  }
  else {
    selected.value.add(key)
    active.value = key
  }
}
function toggleAll() {
  outputError.value = undefined
  selected.value = new Set(allSelected.value ? [] : sheets.value.map(sheet => sheet.key))
}

async function produceOutput(action: OutputAction) {
  const root = output.value?.root
  if (!root || outputDisabled.value)
    return

  const selectedSheets = chosen.value
  const title = batchTitle.value || t('tools.printer.title')
  const locale = i18n.locale.value
  const { orientation } = effectiveSettings.value
  const isCurrent = () => root.isConnected && chosen.value === selectedSheets
    && i18n.locale.value === locale && route.path === '/tools/printer'
  outputAction.value = action
  outputError.value = undefined
  try {
    await document.fonts.ready
    // Let font-dependent widths and slip pagination settle before using the print layout.
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    if (!isCurrent())
      return
    if (action === 'print') {
      window.print()
    }
    else {
      const { exportSheets } = await import('~/utils/printer/export-sheets')
      await exportSheets(action, root, selectedSheets, orientation, title, isCurrent)
    }
  }
  catch {
    if (isCurrent())
      outputError.value = action
  }
  finally {
    outputAction.value = undefined
  }
}
</script>

<template>
  <div class="space-y-4 pb-8">
    <Heading1 class="flex items-center gap-2">
      <Icon name="mdi:printer-outline" class="text-indigo-600 dark:text-indigo-300" aria-hidden="true" />
      {{ $t('tools.printer.title') }}
    </Heading1>
    <div class="space-y-4">
      <PrinterSourcePicker
        :inert="!!outputAction"
        :importing="importing"
        :error="importError"
        :initial-request="initialRequest"
        :current-event-path="currentEventPath"
        @load="load"
      />
      <div class="grid items-start gap-4 lg:grid-cols-[minmax(17rem,21rem)_minmax(0,1fr)]">
        <PrinterPaperSettings v-model="settings" :inert="!!outputAction" />
        <section aria-labelledby="printer-preview-title" class="min-w-0 bg-white shadow-sm border-t-2 border-indigo-400">
          <div class="p-3 sm:p-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="printer-preview-title" class="font-semibold">
                  {{ $t('tools.printer.preview') }}
                </h2>
                <NuxtLink
                  v-if="batch?.path"
                  :to="batch.path"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-1 text-sm text-indigo-700 hover:underline dark:text-indigo-300"
                >
                  {{ $t('tools.printer.openSource') }}
                  <Icon name="mdi:arrow-top-right" aria-hidden="true" />
                </NuxtLink>
              </div>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="{ id, icon } in outputActions"
                  :key="id"
                  class="inline-flex items-center gap-2 border px-3 py-2 font-medium text-sm disabled:cursor-not-allowed disabled:opacity-50"
                  :class="id === 'print'
                    ? 'border-indigo-500 bg-indigo-500 text-white enabled:hover:bg-indigo-600'
                    : 'border-indigo-400 text-indigo-700 enabled:hover:bg-indigo-50 dark:text-indigo-200 dark:enabled:hover:bg-indigo-500/25'"
                  type="button"
                  :disabled="outputDisabled"
                  @click="produceOutput(id)"
                >
                  <Icon v-if="outputAction === id" class="motion-safe:animate-spin" name="mdi:loading" aria-hidden="true" />
                  <Icon v-else :name="icon" aria-hidden="true" />
                  {{ $t(`tools.printer.output.${id}`) }}
                </button>
              </div>
            </div>
            <p v-if="outputAction && outputAction !== 'print'" role="status" class="mt-2 text-sm text-gray-600">
              {{ $t('tools.printer.preparingExport') }}
            </p>
            <p v-if="outputError" role="alert" class="mt-2 text-sm text-red-600 dark:text-red-400">
              {{ $t(`tools.printer.outputError.${outputError}`) }}
            </p>
            <div v-if="sheets.length" :inert="!!outputAction" class="mt-4 border-t border-gray-200 pt-3 space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p role="status" class="text-sm text-gray-600">
                  {{ $t('tools.printer.selected', { selected: chosen.length, total: sheets.length }) }}
                </p>
                <button type="button" class="text-sm text-indigo-700 hover:underline dark:text-indigo-300" @click="toggleAll">
                  {{ $t(allSelected ? 'tools.printer.clearSelection' : 'tools.printer.selectAll') }}
                </button>
              </div>
              <div class="flex flex-wrap gap-2" role="group" :aria-label="$t('tools.printer.scrambleSelection')">
                <div
                  v-for="sheet in sheets"
                  :key="sheet.key"
                  class="inline-flex items-center gap-2 border px-2 py-1.5 text-sm"
                  :class="active === sheet.key ? 'bg-indigo-50 border-indigo-400' : 'border-gray-200'"
                >
                  <input
                    type="checkbox"
                    :aria-label="`${$t('tools.printer.includeScramble')} · ${attemptLabel(sheet)}`"
                    :checked="selected.has(sheet.key)"
                    class="text-indigo-600 focus:ring-indigo-400"
                    @change="toggleSheet(sheet.key)"
                  >
                  <button type="button" :aria-pressed="active === sheet.key" class="hover:underline" @click="active = sheet.key">
                    {{ attemptLabel(sheet) }}
                  </button>
                </div>
              </div>
            </div>
          </div>
          <PrinterPreview :sheet="preview" :settings="effectiveSettings" />
        </section>
      </div>
    </div>
    <PrinterOutput v-if="chosen.length" ref="output" :sheets="chosen" :settings="effectiveSettings" />
  </div>
</template>
