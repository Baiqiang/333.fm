/**
 * Slice equivalence of DR-UD finishes: two finishes of the same state that differ by slice insertions (E, E2, E',
 * M2, S2) are the same solution. Each insertion is written as a change of one same-axis block plus a rotation of
 * the later moves: `E^k` turns `U^a D^b` into `U^(a-k) D^(b+k)` and rotates by `y^k`, M2 swaps R2 and L2 and
 * rotates by x2, S2 swaps F2 and B2 and rotates by z2. Finishes of one state related this way only differ by
 * insertions that cancel (I/D sequences between them), so they share a key.
 */

const FACES = 'UDRLFB'
const POWERS = ['', '', '2', '\'']
type FacePerm = readonly number[]

const compose = (a: FacePerm, b: FacePerm): number[] => a.map(f => b[f])
const IDENTITY: FacePerm = [0, 1, 2, 3, 4, 5]
const Y: FacePerm = [0, 1, 5, 4, 2, 3]
const X2: FacePerm = [1, 0, 2, 3, 5, 4]
const Z2: FacePerm = [1, 0, 3, 2, 4, 5]

/** The 8 rotations keeping the U/D axis. */
const ROTATIONS: FacePerm[] = (() => {
  const out: FacePerm[] = []
  const queue: FacePerm[] = [IDENTITY]
  while (queue.length) {
    const p = queue.pop()!
    if (out.some(r => r.join() === p.join()))
      continue
    out.push(p)
    queue.push(compose(p, Y), compose(p, X2))
  }
  return out
})()
const rotationIndex = (p: FacePerm) => ROTATIONS.findIndex(r => r.every((f, i) => f === p[i]))

interface Block {
  axis: number
  /** Quarter turns of the two faces of the axis, 0..3. */
  powers: [number, number]
}

function blocks(moves: readonly string[]): Block[] | null {
  const out: Block[] = []
  for (const m of moves) {
    const face = FACES.indexOf(m[0])
    const power = m.length === 1 ? 1 : m[1] === '2' ? 2 : m[1] === '\'' ? 3 : 0
    if (face < 0 || !power)
      return null
    const axis = face >> 1
    if (out[out.length - 1]?.axis !== axis)
      out.push({ axis, powers: [0, 0] })
    const block = out[out.length - 1]
    block.powers[face & 1] = (block.powers[face & 1] + power) % 4
  }
  return out
}

function render(block: Block, powers: readonly number[], rotation: FacePerm): string {
  return [0, 1]
    .map(i => ({ face: rotation[block.axis * 2 + i], power: powers[i] }))
    .filter(x => x.power)
    .sort((a, b) => a.face - b.face)
    .map(x => FACES[x.face] + POWERS[x.power])
    .join(' ')
}

/** Smallest rewriting of a DR-UD finish under slice insertions; finishes of one state with equal keys are equivalent. */
export function sliceEquivalenceKey(moves: readonly string[]): string {
  const bs = blocks(moves)
  if (!bs)
    return moves.join(' ')
  const memo = new Map<number, string>()
  const best = (i: number, r: number): string => {
    if (i === bs.length)
      return ''
    const key = i * ROTATIONS.length + r
    const cached = memo.get(key)
    if (cached !== undefined)
      return cached
    const block = bs[i]
    const rotation = ROTATIONS[r]
    let min: string | null = null
    const variant = (powers: number[], turn: FacePerm) => {
      const head = render(block, powers, rotation)
      const rest = best(i + 1, rotationIndex(compose(turn, rotation)))
      const s = [head, rest].filter(Boolean).join(' ')
      if (min === null || s < min)
        min = s
    }
    if (block.axis === 0) {
      let turn: FacePerm = IDENTITY
      for (let k = 0; k < 4; k++) {
        variant([(block.powers[0] + 4 - k) % 4, (block.powers[1] + k) % 4], turn)
        turn = compose(turn, Y)
      }
    }
    else {
      variant([...block.powers], IDENTITY)
      variant(block.powers.map(p => (p + 2) % 4), block.axis === 1 ? X2 : Z2)
    }
    memo.set(key, min!)
    return min!
  }
  return best(0, 0)
}

/** Finishes grouped by slice equivalence, in order of their first member. */
export function groupSliceEquivalent(finishes: readonly string[][]): string[][][] {
  const groups = new Map<string, string[][]>()
  for (const f of finishes) {
    const key = sliceEquivalenceKey(f)
    const group = groups.get(key)
    if (group)
      group.push(f)
    else
      groups.set(key, [f])
  }
  return [...groups.values()]
}
