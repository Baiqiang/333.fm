export { reverseTwists } from '@333fm/utils'

export type Axis = 'x' | 'y' | 'z'

export const CUBE_FACES = ['U', 'D', 'L', 'R', 'F', 'B'] as const
export type CubeFace = typeof CUBE_FACES[number]
export type CubeColors = Record<CubeFace, string>

export const CUBE_COLOR_SCHEMES = {
  popular: {
    U: '#ffffff',
    D: '#ffff00',
    L: '#ffa500',
    R: '#ff0000',
    F: '#008000',
    B: '#0000ff',
  },
  candy: {
    U: '#fff8f0',
    D: '#ffe66d',
    L: '#ffb38a',
    R: '#ff7aa2',
    F: '#7ee0b0',
    B: '#8ab6ff',
  },
  highContrast: {
    U: '#ffffff',
    D: '#ffee00',
    L: '#ff7f00',
    R: '#c00000',
    F: '#00d000',
    B: '#0040ff',
  },
} satisfies Record<string, CubeColors>
export type CubeColorScheme = keyof typeof CUBE_COLOR_SCHEMES

export const FACE_COLORS: CubeColors = CUBE_COLOR_SCHEMES.popular

export const BODY_COLOR = '#1a1a1a'
export const GRAY_COLOR = '#808080'
export const CUBIE_GAP = 0.06

const EDGE_FACELET_PAIRS: Record<string, [number, number]> = {
  '0,1,1': [7, 37],
  '0,1,-1': [1, 46],
  '-1,1,0': [3, 28],
  '1,1,0': [5, 19],
  '0,-1,1': [10, 43],
  '0,-1,-1': [16, 52],
  '-1,-1,0': [12, 34],
  '1,-1,0': [14, 25],
  '1,0,1': [21, 41],
  '-1,0,1': [32, 39],
  '1,0,-1': [23, 48],
  '-1,0,-1': [30, 50],
}

export function isCenter(x: number, y: number, z: number): boolean {
  return [x, y, z].filter(v => v === 0).length === 2
}

export function isEdge(x: number, y: number, z: number): boolean {
  const abs = [Math.abs(x), Math.abs(y), Math.abs(z)]
  return abs.filter(v => v === 1).length === 2 && abs.filter(v => v === 0).length === 1
}

function isESliceEdge(x: number, y: number, z: number, fl: string): boolean {
  const pair = EDGE_FACELET_PAIRS[`${x},${y},${z}`]
  if (!pair)
    return false
  const a = fl[pair[0]]
  const b = fl[pair[1]]
  return a !== 'U' && a !== 'D' && b !== 'U' && b !== 'D'
}

export type FrAxisKey = 'ud' | 'fb' | 'rl'
export type FrEmphasis = 'axis' | 'corners' | 'edges'
export type PensukeBrFacePair = 'fb' | 'rl' | 'ud'
export type PensukeLsAxis = FrAxisKey

const BR_PAIR_AXIS: Record<PensukeBrFacePair, 'x' | 'y' | 'z'> = {
  ud: 'y',
  fb: 'z',
  rl: 'x',
}

const LS_AXIS_MAP: Record<PensukeLsAxis, 'x' | 'y' | 'z'> = {
  ud: 'y',
  fb: 'z',
  rl: 'x',
}

/** BR ring edge cubies for a given LS + BR face pair (after setup rotation, LS is Y). */
function isPensukeBrRingSticker(
  x: number,
  y: number,
  z: number,
  lsAxis: PensukeLsAxis,
  brPair: PensukeBrFacePair,
): boolean {
  const ls = LS_AXIS_MAP[lsAxis]
  const br = BR_PAIR_AXIS[brPair]
  const coord = { x, y, z }
  const onLsLayer = Math.abs(coord[ls]) === 1
  const onBrFace = Math.abs(coord[br]) === 1
  if (ls === 'y')
    return onLsLayer && onBrFace && x === 0
  if (ls === 'z')
    return onLsLayer && onBrFace && z === 0
  return onLsLayer && onBrFace && y === 0
}

function isPensukeBrCornerSticker(
  x: number,
  y: number,
  z: number,
  lsAxis: PensukeLsAxis,
  brPair: PensukeBrFacePair,
): boolean {
  if (!isCornerCubie(x, y, z))
    return false
  const ls = LS_AXIS_MAP[lsAxis]
  const br = BR_PAIR_AXIS[brPair]
  const coord = { x, y, z }
  return Math.abs(coord[ls]) === 1 && Math.abs(coord[br]) === 1
}

function isCornerCubie(x: number, y: number, z: number): boolean {
  return x !== 0 && y !== 0 && z !== 0
}

/**
 * E-slice edges to dim for FR axis emphasis.
 * Setup rotation (x / z') is already applied in buildCubeMoves before rendering,
 * so the FR axis is always vertical in the viewer — hide the physical equator (y = 0).
 */
function isFrIgnoredSliceEdge(x: number, y: number, z: number): boolean {
  return isEdge(x, y, z) && y === 0
}

export function filterColor(
  filter: 'dr' | 'fr' | 'pensuke-br' | undefined,
  face: string,
  x: number,
  y: number,
  z: number,
  fl: string,
  frOptions?: { axis: FrAxisKey, emphasis: FrEmphasis, leaveSlice?: boolean },
  pensukeOptions?: { lsAxis: PensukeLsAxis, brFacePair: PensukeBrFacePair },
  colors: CubeColors = FACE_COLORS,
): string {
  const faceColor = colors[face as CubeFace]
  if (filter === 'pensuke-br' && pensukeOptions) {
    if (isCenter(x, y, z))
      return GRAY_COLOR
    if (isPensukeBrRingSticker(x, y, z, pensukeOptions.lsAxis, pensukeOptions.brFacePair))
      return faceColor
    if (isPensukeBrCornerSticker(x, y, z, pensukeOptions.lsAxis, pensukeOptions.brFacePair))
      return faceColor
    if (isEdge(x, y, z))
      return GRAY_COLOR
    if (isCornerCubie(x, y, z))
      return BODY_COLOR
    return GRAY_COLOR
  }
  if (filter === 'fr' && frOptions) {
    if (isCenter(x, y, z))
      return faceColor
    if (frOptions.emphasis === 'corners' && isEdge(x, y, z))
      return GRAY_COLOR
    if (frOptions.emphasis === 'edges' && isCornerCubie(x, y, z))
      return BODY_COLOR
    if (frOptions.emphasis === 'axis' && frOptions.leaveSlice !== false && isFrIgnoredSliceEdge(x, y, z))
      return GRAY_COLOR
    return faceColor
  }
  if (filter !== 'dr')
    return faceColor
  if (isCenter(x, y, z))
    return faceColor
  if (face === 'U' || face === 'D')
    return '#ffffff'
  if (isEdge(x, y, z) && isESliceEdge(x, y, z, fl)) {
    if (face === 'F' || face === 'B')
      return faceColor
  }
  return GRAY_COLOR
}

export interface FaceletPosition {
  i: number
  x: number
  y: number
  z: number
  axis: Axis
  dir: number
}

export function getFaceletPositions(): FaceletPosition[] {
  const result: FaceletPosition[] = []
  for (let i = 0; i < 18; i++) {
    const y = i < 9 ? 1 : -1
    const x = i % 3 - 1
    const z = (Math.floor(i % 9 / 3) - 1) * y
    result.push({ i, x, y, z, axis: 'y', dir: y })
  }
  for (let i = 18; i < 36; i++) {
    const x = i < 27 ? 1 : -1
    const y = 1 - Math.floor(i % 9 / 3)
    const z = (i % 3 - 1) * -x
    result.push({ i, x, y, z, axis: 'x', dir: x })
  }
  for (let i = 36; i < 54; i++) {
    const z = i < 45 ? 1 : -1
    const x = (i % 3 - 1) * z
    const y = 1 - Math.floor(i % 9 / 3)
    result.push({ i, x, y, z, axis: 'z', dir: z })
  }
  return result
}

export function colorToHex(color: string): number {
  return Number.parseInt(color.slice(1), 16)
}

export { getDRDescription } from '@333fm/utils'
