import { reverseTwists } from '@333fm/utils'

import { DR_STATE_COUNT, getHTRSubsetStats } from './htr-subset-stats'
import { HTR_TRIGGER_DATA } from './htr-trigger-data'

export const HTR_TRIGGER_SOURCE = {
  title: 'HTR Subset Stats',
  author: 'Aedan Bryant',
  url: 'https://docs.google.com/spreadsheets/d/17iChOoeB205t3wHTXMLrjM9si2vtxRgFeYR2z3pn1i0/htmlview#gid=164028783',
  statsUrl: 'https://docs.google.com/spreadsheets/d/17iChOoeB205t3wHTXMLrjM9si2vtxRgFeYR2z3pn1i0/htmlview#gid=0',
  relatedUrl: 'https://docs.google.com/document/d/1cQb_UMFvcVr4-SOR42u8gNMP9Ovx6WXxxUA5tolY8v0/edit',
}

export const HTR_TRIGGER_MEANS = ['solution', 'linearHTR', 'nissHTR'] as const
export type HTRTriggerMean = typeof HTR_TRIGGER_MEANS[number]
export const HTR_TRIGGER_METRICS = ['probability', ...HTR_TRIGGER_MEANS, 'htrDiff'] as const
export type HTRTriggerMetric = typeof HTR_TRIGGER_METRICS[number]

export interface HTRTrigger {
  /** Subset name on /tools/htr-subset-stats, e.g. `4a2 4e`. */
  name: string
  subset: string
  group: string
  edges: string
  qt: number
  trigger: string
  moves: number
  /** Number of DR-UD states in the subset. */
  count: number
  /** Probability is a share of all DR states; the rest are mean move counts. */
  metrics: Record<HTRTriggerMetric, number>
  /** Optimal length distribution per metric, as [length, state count] pairs. */
  distributions: Record<HTRTriggerMean, [number, number][]>
  /** Means of all metrics among states with the same optimal length of the grouping metric. */
  grouped: Record<HTRTriggerMean, Record<HTRTriggerMean, number>[]>
}

let triggers: HTRTrigger[] | null = null

export function getHTRTriggers(): HTRTrigger[] {
  const subsets = getHTRSubsetStats().subsets
  triggers ??= HTR_TRIGGER_DATA.map(({ name, trigger, count, means, distributions, grouped }) => {
    const [subsetName, edges] = name.split(' ')
    const subset = subsets.find(s => s.name === subsetName)!
    const toMeans = (row: number[]) => Object.fromEntries(HTR_TRIGGER_MEANS.map((k, i) => [k, row[i]])) as Record<HTRTriggerMean, number>
    return {
      name,
      subset: subset.name,
      group: subset.group,
      edges,
      qt: subset.qt,
      trigger,
      moves: trigger.split(' ').length,
      count,
      metrics: {
        probability: count / DR_STATE_COUNT,
        ...toMeans(means),
        htrDiff: means[1] - means[2],
      },
      distributions: Object.fromEntries(HTR_TRIGGER_MEANS.map((key, i) => [key, distributions[i]])) as HTRTrigger['distributions'],
      grouped: Object.fromEntries(HTR_TRIGGER_MEANS.map((key, i) => [key, grouped[i].map(toMeans)])) as HTRTrigger['grouped'],
    }
  })
  return triggers
}

/**
 * Percent text split for display; runs of 3+ zeros after the decimal point are compressed,
 * e.g. 0.0000014% → { lead: '0.0', zeros: 5, digits: '14' } rendered as 0.0₅14.
 */
export function splitPercent(share: number): { lead: string, zeros?: number, digits?: string } {
  const p = share * 100
  if (p === 0)
    return { lead: '0' }
  if (p >= 0.995)
    return { lead: p.toFixed(1) }
  let zeros = Math.floor(-Math.log10(p))
  let digits = Math.round(p * 10 ** (zeros + 2)).toString()
  if (digits === '100') {
    zeros--
    digits = '10'
  }
  if (zeros < 3)
    return { lead: `0.${'0'.repeat(zeros)}${digits}` }
  return { lead: '0.0', zeros, digits }
}

type Vec3 = [number, number, number]
type Face = 'U' | 'D' | 'R' | 'L' | 'F' | 'B'

/** x = R, y = U, z = F */
const FACE_NORMALS: Record<Face, Vec3> = {
  R: [1, 0, 0],
  L: [-1, 0, 0],
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
}

export interface HTRTriggerSticker {
  /** Home face of the sticker. */
  color: 'R' | 'L' | 'F' | 'B'
  /** Cubie position, coordinates in {-1, 0, 1}. */
  position: Vec3
  normal: Vec3
}

interface Sticker {
  color: Face
  home: string
  position: Vec3
  normal: Vec3
}

/** Clockwise quarter turn seen from the face on `axis` with `sign`. */
function rotate([x, y, z]: Vec3, axis: number, sign: number): Vec3 {
  if (axis === 0)
    return sign > 0 ? [x, z, -y] : [x, -z, y]
  if (axis === 1)
    return sign > 0 ? [-z, y, x] : [z, y, -x]
  return sign > 0 ? [y, -x, z] : [-y, x, z]
}

function solvedStickers(): Sticker[] {
  return Object.entries(FACE_NORMALS).flatMap(([color, normal]) => {
    const [a, b] = [0, 1, 2].filter(i => normal[i] === 0)
    return [-1, 0, 1].flatMap(u => [-1, 0, 1].map((v) => {
      const position = [...normal] as Vec3
      position[a] = u
      position[b] = v
      return { color: color as Face, home: position.join(), position, normal: [...normal] as Vec3 }
    }))
  })
}

function twist(stickers: Sticker[], algorithm: string) {
  for (const move of algorithm.split(' ').filter(Boolean)) {
    const normal = FACE_NORMALS[move[0] as Face]
    const axis = normal.findIndex(v => v !== 0)
    const turns = move.endsWith('2') ? 2 : move.endsWith('\'') ? 3 : 1
    for (let i = 0; i < turns; i++) {
      for (const s of stickers.filter(s => s.position[axis] === normal[axis])) {
        s.position = rotate(s.position, axis, normal[axis])
        s.normal = rotate(s.normal, axis, normal[axis])
      }
    }
  }
}

/**
 * R/L and F/B stickers of the bad corners and edges of the DR-UD state solved by `trigger`.
 * A corner is bad when its R/L sticker is off the R/L faces; an edge is bad when it moved
 * between the M slice and the other layers.
 */
export function getHTRTriggerStickers(trigger: string): HTRTriggerSticker[] {
  const stickers = solvedStickers()
  twist(stickers, reverseTwists(trigger))
  const pieces = new Map<string, Sticker[]>()
  for (const s of stickers)
    pieces.set(s.home, [...pieces.get(s.home) ?? [], s])
  const result: HTRTriggerSticker[] = []
  for (const [home, piece] of pieces) {
    const homeX = Number(home.split(',')[0])
    let bad = false
    if (piece.length === 3)
      bad = piece.find(s => s.color === 'R' || s.color === 'L')!.normal[0] === 0
    else if (piece.length === 2)
      bad = (homeX === 0) !== (piece[0].position[0] === 0)
    if (!bad)
      continue
    for (const s of piece) {
      if (s.color !== 'U' && s.color !== 'D')
        result.push({ color: s.color, position: s.position, normal: s.normal })
    }
  }
  return result
}
