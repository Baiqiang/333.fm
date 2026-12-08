<script setup lang="ts">
import type { SheetSettings } from '~/utils/printer/paper'
import { corners, notationPositions, orientations, sheetModes, sheetSizeLimits, writingBoxOptions, writingBoxPositions } from '~/utils/printer/paper'

const settings = defineModel<SheetSettings>({ required: true })
const sizeFields = [
  { key: 'margin', unit: 'mm' },
  { key: 'notationFontSize', unit: 'pt' },
  { key: 'titleFontSize', unit: 'pt' },
  { key: 'diagramWidth', unit: 'mm' },
  { key: 'writingBoxSize', unit: 'mm' },
] as const
</script>

<template>
  <section aria-labelledby="printer-settings-title" class="min-w-0 bg-white p-3 sm:p-4 shadow-sm border-t-2 border-indigo-400">
    <h2 id="printer-settings-title" class="font-semibold mb-3">
      {{ $t('tools.printer.paperSettings') }}
    </h2>
    <div class="space-y-3">
      <fieldset>
        <legend class="mb-1 text-sm font-medium">
          {{ $t('tools.printer.field.sheetMode') }}
        </legend>
        <div class="grid grid-cols-3 gap-1.5">
          <label v-for="mode in sheetModes" :key="mode" class="mode">
            <input v-model="settings.mode" class="sr-only" type="radio" name="printer-sheet-mode" :value="mode">
            <Icon :name="mode === 'a4' ? 'mdi:file-outline' : mode === 'slip' ? 'mdi:content-cut' : 'mdi:clipboard-text-outline'" class="size-5" aria-hidden="true" />
            <span>{{ $t(`tools.printer.sheetMode.${mode}`) }}</span>
          </label>
        </div>
      </fieldset>
      <p v-if="settings.mode === 'exam'" class="text-sm text-gray-600">
        {{ $t('tools.printer.examHint') }}
      </p>
      <template v-else>
        <p v-if="settings.mode === 'slip'" class="text-sm text-gray-600">
          {{ $t('tools.printer.slipHint') }}
        </p>
        <div class="grid grid-cols-2 gap-2">
          <label class="field">
            <span>{{ $t('tools.printer.field.orientation') }}</span>
            <select v-model="settings.orientation">
              <option v-for="value in orientations" :key="value" :value="value">
                {{ $t(`tools.printer.orientation.${value}`) }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>{{ $t('tools.printer.position') }}</span>
            <select v-model="settings.corner">
              <option v-for="value in corners" :key="value" :value="value">
                {{ $t(`tools.printer.corner.${value}`) }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>{{ $t('tools.printer.field.notationPosition') }}</span>
            <select v-model="settings.notationPosition">
              <option v-for="value in notationPositions" :key="value" :value="value">
                {{ $t(`tools.printer.notationPosition.${value}`) }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>{{ $t('tools.printer.field.writingBoxes') }}</span>
            <select v-model="settings.writingBoxes">
              <option v-for="value in writingBoxOptions" :key="value" :value="value">
                {{ $t(`tools.printer.writingBoxes.${value}`) }}
              </option>
            </select>
          </label>
          <label v-if="settings.writingBoxes" class="field col-span-2">
            <span>{{ $t('tools.printer.field.writingBoxPosition') }}</span>
            <select v-model="settings.writingBoxPosition">
              <option v-for="value in writingBoxPositions" :key="value" :value="value">
                {{ $t(`tools.printer.writingBoxPosition.${value}`) }}
              </option>
            </select>
          </label>
        </div>
      </template>
      <div class="flex flex-wrap gap-x-3 gap-y-2 border-t border-gray-200 pt-3">
        <label v-if="settings.mode !== 'exam'" class="flex items-center gap-1.5 text-sm">
          <input v-model="settings.inverted" type="checkbox" class="text-indigo-500 focus:ring-indigo-400">
          {{ $t('tools.printer.inverted') }}
        </label>
        <label v-if="settings.mode !== 'exam'" class="flex items-center gap-1.5 text-sm">
          <input v-model="settings.notationBold" type="checkbox" class="text-indigo-500 focus:ring-indigo-400">
          {{ $t('tools.printer.notationBold') }}
        </label>
        <label class="flex items-center gap-1.5 text-sm">
          <input v-model="settings.showTitle" type="checkbox" class="text-indigo-500 focus:ring-indigo-400">
          {{ $t('tools.printer.showTitle') }}
        </label>
        <label v-if="settings.mode === 'slip'" class="flex items-center gap-1.5 text-sm">
          <input v-model="settings.sixSlipsPerPage" type="checkbox" class="text-indigo-500 focus:ring-indigo-400">
          {{ $t('tools.printer.sixSlipsPerPage') }}
        </label>
      </div>
      <div v-if="settings.mode !== 'exam'" class="space-y-2">
        <template v-for="{ key, unit } in sizeFields" :key="key">
          <label v-if="(key !== 'writingBoxSize' || settings.writingBoxes) && (key !== 'titleFontSize' || settings.showTitle)" class="field">
            <span class="flex items-center justify-between gap-2">
              {{ $t(`tools.printer.${key}`) }}
              <span class="text-xs text-gray-600 tabular-nums">{{ settings[key] }} {{ unit }}</span>
            </span>
            <input
              v-model.number="settings[key]"
              v-bind="sheetSizeLimits[key]"
              type="range"
              class="w-full accent-indigo-500"
              :aria-valuetext="`${settings[key]} ${unit}`"
            >
          </label>
        </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
@reference "~/assets/css/tailwind.css";

.mode {
  @apply flex flex-col min-w-0 items-center justify-center gap-1 border border-gray-200 px-1.5 py-2 text-center text-sm leading-tight
    cursor-pointer text-gray-700 hover:bg-gray-50 focus-within:outline-2 focus-within:outline-indigo-400 dark:border-gray-700 dark:text-gray-200;

  &:has(input:checked) {
    @apply border-indigo-400 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-500/25 dark:text-indigo-100;
  }
}

.field {
  @apply flex flex-col min-w-0 gap-1 text-sm;

  select {
    @apply w-full border-gray-300 text-sm py-1.5 pl-2 pr-8 focus:border-indigo-400 focus:ring-indigo-400;
  }
}
</style>
