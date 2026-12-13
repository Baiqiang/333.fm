export interface NavEntry {
  title: string
  path: string
  icon: string
}

export function useTrainingNavs() {
  const { t } = useI18n()
  return computed<NavEntry[]>(() => [
    { title: t('endless.shortTitle'), path: '/endless', icon: 'mdi:stairs-up' },
    { title: t('drTrigger.shortTitle'), path: '/dr-trigger', icon: 'mdi:target' },
    { title: t('tools.frTrainer.title'), path: '/tools/fr-trainer', icon: 'mdi:cube-outline' },
    { title: t('tools.pensukeTrainer.title'), path: '/tools/pensuke-trainer', icon: 'mdi:school-outline' },
    { title: t('quiz.shortTitle'), path: '/quiz', icon: 'mdi:help-circle-outline' },
  ])
}

export function useToolNavs() {
  const { t } = useI18n()
  return computed<NavEntry[]>(() => [
    { title: t('if.title'), path: '/if', icon: 'mdi:wave-arrow-up' },
    { title: t('sf.title'), path: '/sf', icon: 'mdi:layers-outline' },
    { title: t('tools.printer.title'), path: '/tools/printer', icon: 'mdi:printer-outline' },
    { title: t('tools.drCaseRecognizer.title'), path: '/tools/dr-case-recognizer', icon: 'mdi:eye-outline' },
    { title: t('tools.htrSubsetStats.title'), path: '/tools/htr-subset-stats', icon: 'mdi:chart-bar' },
    { title: t('tools.htrTriggers.title'), path: '/tools/htr-subset-lengths', icon: 'mdi:table-search' },
    { title: t('tools.drCaseLengths.title'), path: '/tools/dr-case-lengths', icon: 'mdi:table-large' },
    { title: t('tools.solutionStats.title'), path: '/tools/solution-stats', icon: 'mdi:chart-timeline-variant' },
  ])
}
