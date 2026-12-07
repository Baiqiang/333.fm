export interface DRTriggerSolution {
  length: number
  eoBreaking: boolean
  trigger: number
  solution: string
}

export function formatArm(arm: string): string {
  if (arm.length === 2)
    return `ARM-${armQuery(arm)}`
  return arm
}

/** ARM digits (`21`) as a search value (`2c1e`). */
export function armQuery(arm: string): string {
  return arm.length === 2 ? `${arm[0]}c${arm[1]}e` : arm
}
