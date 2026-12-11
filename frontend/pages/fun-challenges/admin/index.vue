<script setup lang="ts">
import { Algorithm } from 'insertionfinder'

definePageMeta({
  middleware: 'auth',
})
const user = useUser()
if (!user.isFunChallengeAdmin)
  throw createError({ statusCode: 403 })

const i18n = useI18n()
const { t } = i18n
const dayjs = useDayjs()
useSeoMeta({
  title: t('funChallenge.admin.title'),
})
const { data: competitions, refresh } = await useApi<(Competition & { attendees: number })[]>('/fun-challenges/admin/competitions')

const DATETIME_FORMAT = 'YYYY-MM-DDTHH:mm'
const CUSTOM_DURATION = 0
const durationOptions = [
  { label: t('funChallenge.admin.durations.oneDay'), value: 1 },
  { label: t('funChallenge.admin.durations.threeDays'), value: 3 },
  { label: t('funChallenge.admin.durations.week'), value: 7 },
  { label: t('funChallenge.admin.durations.custom'), value: CUSTOM_DURATION },
]

function defaultForm() {
  const startTime = dayjs().add(1, 'day').startOf('day')
  return {
    subType: CompetitionSubType.QTM_CHALLENGE,
    format: CompetitionFormat.BO1,
    startTime: startTime.format(DATETIME_FORMAT),
    durationDays: 7,
    endTime: startTime.add(7, 'day').format(DATETIME_FORMAT),
    scrambles: '',
  }
}
const form = reactive(defaultForm())
const editing = ref<Competition | null>(null)
const loading = ref(false)

const start = computed(() => form.startTime ? dayjs(form.startTime) : null)
const end = computed(() => {
  if (form.durationDays !== CUSTOM_DURATION)
    return start.value?.add(form.durationDays, 'day') ?? null
  return form.endTime ? dayjs(form.endTime) : null
})
const timezone = `${Intl.DateTimeFormat().resolvedOptions().timeZone} (UTC${dayjs().format('Z')})`
const durationText = computed(() => {
  if (!start.value || !end.value)
    return ''
  const hours = end.value.diff(start.value, 'hour')
  return t('funChallenge.admin.duration', { days: Math.floor(hours / 24), hours: hours % 24 })
})
const scrambleCount = computed(() => form.format === CompetitionFormat.MO3 ? 3 : 1)
const scrambleLines = computed(() => form.scrambles.split('\n').map(scramble => scramble.trim()).filter(Boolean))
function isValidScramble(scramble: string) {
  try {
    return !!new Algorithm(scramble)
  }
  catch {
    return false
  }
}
const scrambleChecks = computed(() => scrambleLines.value.map(scramble => ({ scramble, valid: isValidScramble(scramble) })))
const scrambleError = computed(() => {
  if (scrambleLines.value.length === 0)
    return ''
  if (scrambleLines.value.length !== scrambleCount.value)
    return t('funChallenge.admin.scrambleCountError', { expected: scrambleCount.value, actual: scrambleLines.value.length })
  if (scrambleChecks.value.some(check => !check.valid))
    return t('funChallenge.admin.scrambleInvalid')
  return ''
})
const formState = computed(() => !!start.value && !!end.value && end.value.isAfter(start.value) && !scrambleError.value)

const subTypeOptions = [
  CompetitionSubType.QTM_CHALLENGE,
  CompetitionSubType.STM_CHALLENGE,
  CompetitionSubType.ATM_CHALLENGE,
  CompetitionSubType.CENTER_SOLVED_CHALLENGE,
].map(value => ({
  label: `${t(`funChallenge.types.${value}`)} (${competitionMetric({ type: CompetitionType.FUN_CHALLENGE, subType: value })})`,
  value,
}))
const formatOptions = [
  { label: t('common.bo1'), value: CompetitionFormat.BO1 },
  { label: t('common.mo3'), value: CompetitionFormat.MO3 },
]

function setStart(time: ReturnType<typeof dayjs>) {
  form.startTime = time.format(DATETIME_FORMAT)
}

function resetForm() {
  Object.assign(form, defaultForm())
  editing.value = null
}

function edit(competition: Competition) {
  const startTime = dayjs(competition.startTime)
  const endTime = dayjs(competition.endTime)
  const days = endTime.diff(startTime, 'day', true)
  editing.value = competition
  Object.assign(form, {
    subType: competition.subType,
    format: competition.format,
    startTime: startTime.format(DATETIME_FORMAT),
    durationDays: durationOptions.some(option => option.value === days) ? days : CUSTOM_DURATION,
    endTime: endTime.format(DATETIME_FORMAT),
    scrambles: competition.scrambles.map(scramble => scramble.scramble).join('\n'),
  })
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function submit() {
  if (!formState.value || loading.value)
    return
  loading.value = true
  try {
    const body = {
      startTime: start.value!.toISOString(),
      endTime: end.value!.toISOString(),
      scrambles: scrambleLines.value.length ? scrambleLines.value : undefined,
    }
    const { error, refresh: submitRefresh } = editing.value
      ? await useApiPost<Competition>(`/fun-challenges/admin/${editing.value.alias}/update`, { body, immediate: false })
      : await useApiPost<Competition>('/fun-challenges/admin/create', {
        body: { ...body, subType: form.subType, format: form.format },
        immediate: false,
      })
    await submitRefresh()
    if (error.value)
      throw error.value
    resetForm()
    await refresh()
  }
  catch (e: any) {
    const message = (e.data || e.response?.data)?.message || e.message
    alert(message)
  }
  finally {
    loading.value = false
  }
}

async function postAction(path: string, confirmMessage: string) {
  if (!confirm(confirmMessage))
    return
  const { error } = await useApiPost(path)
  if (error.value)
    alert((error.value.data as any)?.message || error.value.message)
  await refresh()
}

async function deleteCompetition(competition: Competition) {
  if (!confirm(t('funChallenge.admin.deleteConfirm', { name: displayName(competition) })))
    return
  const { error } = await useApiDelete(`/fun-challenges/admin/${competition.alias}`)
  if (error.value)
    alert((error.value.data as any)?.message || error.value.message)
  if (editing.value?.id === competition.id)
    resetForm()
  await refresh()
}

function displayName(competition: Competition) {
  return competitionName(competition, undefined, i18n)
}

function formatTime(time: string) {
  return dayjs(time).format('YYYY-MM-DD HH:mm')
}
</script>

<template>
  <div>
    <Heading1>
      {{ $t('funChallenge.admin.title') }}
    </Heading1>
    <div v-if="editing" class="my-2 text-sm bg-gray-50 border-l-2 md:border-l-4 border-orange-500 p-2 flex items-center gap-2">
      {{ $t('funChallenge.admin.editing', { name: displayName(editing) }) }}
      <button class="text-indigo-500" @click="resetForm">
        {{ $t('funChallenge.admin.cancelEdit') }}
      </button>
    </div>
    <FormWrapper class="clear-both" @submit="submit">
      <FormInput
        v-model="form.subType"
        type="select"
        :label="$t('funChallenge.type')"
        :options="subTypeOptions"
        :state="null"
        :attrs="{ disabled: !!editing }"
      />
      <FormInput
        v-model="form.format"
        type="select"
        :label="$t('common.format')"
        :options="formatOptions"
        :state="null"
        :attrs="{ disabled: !!editing }"
      />
      <FormInput
        v-model="form.startTime"
        type="datetime-local"
        :label="$t('funChallenge.admin.startTime')"
        :state="null"
      >
        <template #description>
          <div class="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <button type="button" class="px-2 py-1 bg-gray-100 hover:bg-gray-200" @click="setStart(dayjs())">
              {{ $t('funChallenge.admin.now') }}
            </button>
            <button type="button" class="px-2 py-1 bg-gray-100 hover:bg-gray-200" @click="setStart(dayjs().startOf('day'))">
              {{ $t('funChallenge.admin.today') }}
            </button>
            <button type="button" class="px-2 py-1 bg-gray-100 hover:bg-gray-200" @click="setStart(dayjs().add(1, 'day').startOf('day'))">
              {{ $t('funChallenge.admin.tomorrow') }}
            </button>
            <span class="text-gray-500">{{ $t('funChallenge.admin.timezone', { timezone }) }}</span>
          </div>
        </template>
      </FormInput>
      <FormLabel :label="$t('funChallenge.admin.durationLabel')">
        <div class="flex flex-wrap gap-2 mb-2">
          <button
            v-for="option in durationOptions"
            :key="option.value"
            type="button"
            class="px-3 py-1 text-sm"
            :class="form.durationDays === option.value ? 'bg-indigo-500 text-white' : 'bg-gray-100 hover:bg-gray-200'"
            @click="form.durationDays = option.value"
          >
            {{ option.label }}
          </button>
        </div>
      </FormLabel>
      <FormInput
        v-if="form.durationDays === CUSTOM_DURATION"
        v-model="form.endTime"
        type="datetime-local"
        :label="$t('funChallenge.admin.endTime')"
        :state="null"
      />
      <FormLabel v-if="start && end">
        <div class="mb-2 text-sm bg-gray-50 border-l-2 md:border-l-4 border-blue-500 p-2">
          {{ start.format('YYYY-MM-DD HH:mm') }} - {{ end.format('YYYY-MM-DD HH:mm') }} ({{ durationText }})
          <div v-if="!end.isAfter(start)" class="text-red-500">
            {{ $t('funChallenge.admin.endBeforeStart') }}
          </div>
        </div>
      </FormLabel>
      <FormInput
        v-model="form.scrambles"
        type="textarea"
        :rows="4"
        :label="$t('funChallenge.admin.scrambles')"
        :state="null"
      >
        <template #description>
          {{ $t('funChallenge.admin.scramblesDescription', { count: scrambleCount }) }}
          <div v-if="scrambleError" class="text-red-500">
            {{ scrambleError }}
          </div>
          <div v-for="(check, index) in scrambleChecks" :key="index" class="font-mono text-sm" :class="check.valid ? 'text-gray-600' : 'text-red-500'">
            {{ index + 1 }}. {{ check.scramble }}
          </div>
        </template>
      </FormInput>
      <div class="mt-4">
        <button
          class="px-2 py-1 text-white bg-blue-500 focus:outline-hidden"
          :class="{ 'opacity-50 cursor-not-allowed': !formState || loading }"
          :disabled="!formState || loading"
          @click.prevent="submit"
        >
          {{ editing ? $t('funChallenge.admin.save') : $t('form.submit') }}
        </button>
      </div>
    </FormWrapper>

    <h2 class="font-bold text-lg md:text-2xl my-4">
      {{ $t('funChallenge.admin.recent') }}
    </h2>
    <div class="flex flex-col gap-3">
      <div v-for="competition in competitions" :key="competition.id" class="bg-white shadow-md p-4">
        <NuxtLink :to="competitionPath(competition)" class="text-indigo-500 font-bold">
          {{ displayName(competition) }}
        </NuxtLink>
        <div class="text-sm text-gray-500">
          {{ competition.alias }}
        </div>
        <div class="text-sm">
          {{ $t(`funChallenge.types.${competition.subType}`) }} ({{ competitionMetric(competition) }})
          · {{ competition.format === CompetitionFormat.MO3 ? $t('common.mo3') : $t('common.bo1') }}
          · {{ $t(`funChallenge.admin.statuses.${competition.status}`) }}
          · {{ $t('funChallenge.admin.attendees', { count: competition.attendees }) }}
        </div>
        <div class="text-sm text-gray-500">
          {{ formatTime(competition.startTime) }} - {{ competition.endTime ? formatTime(competition.endTime) : '' }}
        </div>
        <div class="mt-2 flex flex-wrap gap-2">
          <button
            v-if="competition.status === CompetitionStatus.NOT_STARTED"
            class="px-2 py-1 text-white bg-blue-500"
            @click="edit(competition)"
          >
            {{ $t('funChallenge.admin.edit') }}
          </button>
          <button
            v-if="competition.status === CompetitionStatus.NOT_STARTED"
            class="px-2 py-1 text-white bg-indigo-500"
            @click="postAction(`/fun-challenges/admin/${competition.alias}/start`, $t('funChallenge.admin.startConfirm', { name: displayName(competition) }))"
          >
            {{ $t('funChallenge.admin.start') }}
          </button>
          <button
            v-if="competition.status !== CompetitionStatus.ENDED"
            class="px-2 py-1 text-white bg-orange-500"
            @click="postAction(`/fun-challenges/admin/${competition.alias}/end`, $t('funChallenge.admin.endConfirm', { name: displayName(competition) }))"
          >
            {{ $t('funChallenge.admin.end') }}
          </button>
          <button
            v-if="competition.status === CompetitionStatus.NOT_STARTED"
            class="px-2 py-1 text-white bg-rose-500"
            @click="deleteCompetition(competition)"
          >
            {{ $t('funChallenge.admin.delete') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
