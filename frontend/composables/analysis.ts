const cache = new Map<number, Ref<SubmissionAnalysis | null | undefined>>()
const pending = new Set<number>()
let timer: ReturnType<typeof setTimeout> | null = null

function entry(id: number) {
  let value = cache.get(id)
  if (!value) {
    value = ref<SubmissionAnalysis | null | undefined>(undefined)
    cache.set(id, value)
  }
  return value
}

async function flush() {
  timer = null
  const ids = [...pending]
  pending.clear()
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100)
    try {
      const list = await useClientApi<SubmissionAnalysis[]>('/analysis', { params: { ids: chunk.join(',') } })
      const found = new Map(list.map(a => [a.submissionId, a]))
      for (const id of chunk) entry(id).value = found.get(id) ?? null
    }
    catch {
      for (const id of chunk) entry(id).value = null
    }
  }
}

/** Step analysis of a submission, fetched on the client in batches with other cards on the page. */
export function useSubmissionAnalysis(id: MaybeRefOrGetter<number | undefined>, enabled: MaybeRefOrGetter<boolean> = true) {
  const analysis = ref<SubmissionAnalysis | null | undefined>(undefined)
  onMounted(() => {
    watchEffect(() => {
      const value = toValue(id)
      if (!value || !toValue(enabled))
        return
      const stored = entry(value)
      if (stored.value === undefined && !pending.has(value)) {
        pending.add(value)
        timer ??= setTimeout(flush, 30)
      }
      analysis.value = stored.value
    })
  })
  return analysis
}
