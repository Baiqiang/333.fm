<script setup lang="ts">
import type { PrinterScramble } from '~/utils/printer/scramble'
import { maxExamMoves } from '~/utils/printer/paper'

defineProps<{
  title?: string
  scramble: PrinterScramble
}>()

const { t } = useI18n()
const rules = ['time', 'writing', 'derive', 'limit', 'count', 'notation']
const tables = [
  { caption: 'faceTurns', faces: 'RUFLDB' },
  { caption: 'rotations', faces: 'xyz' },
]
const turns = [
  { label: 'clockwise', suffix: '' },
  { label: 'counterclockwise', suffix: '\'' },
  { label: 'halfTurn', suffix: '2' },
]
const candidateFields = ['tools.printer.exam.competitor', 'common.wcaId', 'tools.printer.exam.registrantId']
</script>

<template>
  <article class="exam" data-printer-paper data-mode="exam">
    <header class="exam-header">
      <div class="instructions">
        <p class="event">
          {{ $t('tools.printer.exam.event') }}
        </p>
        <ul>
          <li v-for="rule in rules" :key="rule">
            {{ t(`tools.printer.exam.rule.${rule}`, { max: maxExamMoves }) }}
          </li>
        </ul>
        <table v-for="table in tables" :key="table.caption">
          <caption>{{ t(`tools.printer.exam.${table.caption}`) }}</caption>
          <tbody>
            <tr v-for="turn in turns" :key="turn.label">
              <th scope="row">
                {{ t(`tools.printer.exam.${turn.label}`) }}
              </th>
              <td v-for="face in table.faces" :key="face">
                {{ face }}{{ turn.suffix }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="details">
        <h3 v-if="title" class="exam-title">
          {{ title }}
        </h3>
        <div class="fields">
          <div v-for="field in candidateFields" :key="field" class="writing-field">
            {{ t(field) }}<span aria-hidden="true" />
          </div>
        </div>
        <div class="fields">
          <p class="grading">
            {{ $t('tools.printer.exam.grading') }}
          </p>
          <div class="grading-fields">
            <div class="writing-field">
              {{ $t('tools.printer.exam.grader') }}<span aria-hidden="true" />
            </div>
            <div class="writing-field">
              {{ $t('tools.printer.exam.result') }}<span aria-hidden="true" />
            </div>
          </div>
        </div>
        <div class="diagram">
          <PrinterCubeNet :facelets="scramble.facelets" />
        </div>
      </div>
    </header>
    <div class="exam-scramble">
      <strong>{{ $t('tools.printer.exam.scramble') }}</strong>
      <PrinterNotation class="exam-notation" :notation="scramble.notation" :font-size="15" :font-weight="600" />
    </div>
    <div class="answers" role="group" :aria-label="$t('tools.printer.exam.answers')">
      <span v-for="index in maxExamMoves" :key="index" aria-hidden="true" />
    </div>
  </article>
</template>

<style scoped>
.exam {
  --exam-border: .24mm solid currentColor;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto minmax(0, 1fr);
  flex: none;
  width: var(--printer-width);
  height: var(--printer-height);
  padding: var(--printer-margin);
  overflow: hidden;
  color: #111;
  background: #fff;
  font-size: 9.5pt;
  line-height: 1.35;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.exam-header {
  display: grid;
  grid-template-columns: minmax(0, 11fr) minmax(0, 9fr);
  border: var(--exam-border);
}

.instructions {
  padding: 3mm 3.5mm;
}

.event {
  margin: 0 0 2.5mm;
  font-size: 24pt;
  font-weight: 700;
  line-height: 1.15;
  text-align: center;
}

.instructions ul {
  margin: 0;
  padding-inline-start: 3.5mm;
  list-style-type: disc;
}

.instructions table {
  width: 100%;
  margin-block-start: 2mm;
  border-collapse: collapse;
}

.instructions :is(table, th, td) {
  border-color: currentColor;
}

.instructions caption {
  caption-side: top;
  padding-block-end: .6mm;
  font-weight: 700;
  text-align: start;
}

.exam .instructions th {
  width: 34%;
  background: transparent;
  color: inherit;
  font-weight: 400;
  white-space: nowrap;
  text-align: start;
}

.exam .instructions tr {
  background: transparent;
}

.instructions td {
  color: inherit;
  text-align: center;
  white-space: nowrap;
}

.details {
  display: flex;
  flex-direction: column;
  border-inline-start: var(--exam-border);
}

.exam-title {
  display: grid;
  place-items: center;
  min-height: 13mm;
  margin: 0;
  padding: 2.5mm 3mm;
  font-size: 13pt;
  font-weight: 700;
  line-height: 1.22;
  text-align: center;
  overflow-wrap: anywhere;
}

.fields {
  display: grid;
  gap: 2mm;
  padding: 2.5mm 3mm;
  border-block-start: var(--exam-border);
}

.grading {
  text-align: center;
  font-weight: 600;
}

.grading-fields {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 3mm;
}

.writing-field {
  display: flex;
  align-items: baseline;
  gap: 1.2mm;
  white-space: nowrap;
}

.writing-field span {
  flex: 1;
  border-bottom: .2mm solid currentColor;
}

.diagram {
  display: grid;
  flex: 1;
  place-items: center;
  padding: 1.5mm 3mm;
  border-block-start: var(--exam-border);
}

.diagram svg {
  display: block;
  width: 64mm;
  max-width: 100%;
  height: auto;
}

.exam-scramble {
  padding: 1.8mm 2.5mm;
  border: var(--exam-border);
  border-block-start: 0;
  text-align: center;
}

.instructions td {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.exam-notation {
  margin: .5mm 0 0;
  line-height: 1.25;
}

.answers {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  grid-auto-rows: minmax(0, 1fr);
  align-items: end;
  justify-items: center;
  padding: 0 2mm 5mm;
  border: var(--exam-border);
  border-block-start: 0;
}

.answers span {
  width: 9mm;
  border-bottom: .6mm solid currentColor;
}
</style>
