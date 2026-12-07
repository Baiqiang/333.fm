export interface HTRSubsetDef {
  name: string
  group: string
  qt: number
  /** Raw corner subsets merged into this subset, e.g. `4a3` and `4b3` for `4c3`. */
  members: string[]
  edgeBuckets: number[][]
}

const ALL_EDGES = [[0], [2], [4], [6], [8]]
const MERGED_EDGES = [[0, 8], [2, 6], [4]]

export const HTR_SUBSET_DEFS: HTRSubsetDef[] = [
  ...[0, 3, 4].map(qt => ({ name: `0c${qt}/8c${qt}`, group: '0c/8c', qt, members: [`0c${qt}`, `8c${qt}`], edgeBuckets: ALL_EDGES })),
  ...[3, 4, 5].map(qt => ({ name: `2c${qt}/6c${qt}`, group: '2c/6c', qt, members: [`2c${qt}`, `6c${qt}`], edgeBuckets: ALL_EDGES })),
  ...[1, 2].map(qt => ({ name: `4a${qt}`, group: '4a', qt, members: [`4a${qt}`], edgeBuckets: MERGED_EDGES })),
  ...[2, 5].map(qt => ({ name: `4b${qt}`, group: '4b', qt, members: [`4b${qt}`], edgeBuckets: MERGED_EDGES })),
  ...[3, 4].map(qt => ({ name: `4c${qt}`, group: '4c', qt, members: [`4a${qt}`, `4b${qt}`], edgeBuckets: MERGED_EDGES })),
]

export const HTR_SUBSET_GROUPS = ['0c/8c', '2c/6c', '4a', '4b', '4c']

/** Display name of a subset or group: the mirror half is dropped, `2c3/6c3` → `2c3`, `0c/8c` → `0c`. */
export function formatHtrSubset(name: string): string {
  return name.replace(/\b([02])c(\d?)\/[68]c\2\b/g, '$1c$2')
}

const DEF_OF_RAW = new Map(HTR_SUBSET_DEFS.flatMap(def => def.members.map(m => [m, def])))

/** xc ye = (8-x)c (8-y)e: 6c/8c cases are bucketed by the bad edges of their 2c/0c counterpart. */
function canonicalBadEdges(rawSubset: string, badEdges: number) {
  return rawSubset.startsWith('6c') || rawSubset.startsWith('8c') ? 8 - badEdges : badEdges
}

/** Display name of a DR subset with its bad edges in the 2c/0c form: `2c3/6c3` from `6c3` with 6 bad edges → `2c3 2e`. */
export function formatDRSubset(htrSubset: string, rawSubset: string | null, badEdges: number | null): string {
  const name = formatHtrSubset(htrSubset)
  return badEdges === null ? name : `${name} ${rawSubset ? canonicalBadEdges(rawSubset, badEdges) : badEdges}e`
}

/** Merged HTR subset and edge bucket of a raw corner subset (e.g. `4b3`) with its bad edge count. */
export function htrSubsetOf(rawSubset: string, badEdges: number) {
  const def = DEF_OF_RAW.get(rawSubset)
  if (!def)
    return null
  const edges = canonicalBadEdges(rawSubset, badEdges)
  const bucket = def.edgeBuckets.findIndex(b => b.includes(edges))
  return { def, bucket, edges: def.edgeBuckets[bucket].map(e => `${e}e`).join('/') }
}
