<script setup lang="ts">
definePageMeta({
  middleware: 'auth',
})
const { t } = useI18n()
const route = useRoute()
const submissions = ref<Submission[]>([])
const meta = usePaginationMeta()
const editModal = ref(false)
const editDialog = useConfirmDialog(editModal)
const note = ref('')
useOnSubmissionChange(fetchData)
await fetchData()
async function fetchData() {
  const { data } = await useApi<Pagination<Submission>>('/user/favorites', {
    params: {
      page: route.query.page,
      limit: DEFAULT_LIMIT,
    },
  })
  submissions.value = data.value!.items
  meta.value = data.value!.meta
}
async function editNote(id: number) {
  const submission = submissions.value.find(s => s.id === id)
  if (!submission)
    return
  note.value = submission.favoriteNote ?? ''
  const { isCanceled } = await editDialog.reveal()
  if (isCanceled)
    return
  const { data, error } = await useApiPost<{ note: string | null }>(`/user/favorite/${id}/note`, {
    body: {
      note: note.value,
    },
  })
  if (!error.value)
    submission.favoriteNote = data.value!.note
  else alert(error.value.message)
}
useSeoMeta({
  title: t('user.favorites'),
})
</script>

<template>
  <div class="">
    <h2 class="font-bold text-lg my-2">
      {{ $t('user.favorites') }}
    </h2>
    <Submissions :submissions="submissions">
      <template #header="submission">
        <div class="flex items-start gap-1 text-sm my-1">
          <div v-if="submission.favoriteNote" class="bg-yellow-50 dark:bg-yellow-900/30 border-l-2 border-yellow-400 px-2 py-0.5 whitespace-pre-wrap break-words">
            {{ submission.favoriteNote }}
          </div>
          <button class="text-indigo-500 flex items-center gap-0.5 shrink-0 cursor-pointer" @click="editNote(submission.id)">
            <Icon name="mdi:pencil" />
            <span v-if="!submission.favoriteNote">{{ $t('user.favoriteNote.add') }}</span>
          </button>
        </div>
      </template>
    </Submissions>
    <Pagination :meta="meta" @update="fetchData" />
  </div>
  <Teleport to="body">
    <Modal v-if="editModal" :cancel="editDialog.cancel">
      <div class="mb-4">
        <p class="mb-1">
          {{ $t('user.favoriteNote.edit') }}
        </p>
        <textarea
          v-model="note"
          class="w-full"
          rows="4"
          maxlength="500"
          :placeholder="$t('user.favoriteNote.placeholder')"
        />
      </div>
      <div class="flex gap-2 justify-end">
        <button class="bg-indigo-500 hover:bg-indigo-500/90 text-white cursor-pointer px-2 py-1" @click="editDialog.confirm">
          {{ $t('form.save') }}
        </button>
        <button class="bg-gray-300 hover:bg-gray-300/80 cursor-pointer px-2 py-1" @click="editDialog.cancel">
          {{ $t('form.cancel') }}
        </button>
      </div>
    </Modal>
  </Teleport>
</template>
