/**
 * Run `listener` whenever a submission changes on this client.
 * Registered on mount only: the event bus is process-global and SSR never disposes component scopes,
 * so registering during server render would leak every request's component tree.
 */
export function useOnSubmissionChange(listener: () => unknown) {
  onMounted(() => useEventBus('submission').on(listener))
}
