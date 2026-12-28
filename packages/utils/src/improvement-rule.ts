/** Families of equal sequences a solution improvement replaces parts with, each with one of its members. */
export const IMPROVEMENT_RULES = [
  { id: 'R1', example: 'U2 R U2 L2 U R2 = L2 U R2 D2 R D2' },
  { id: 'R2', example: 'R2 U2 L2 U\' R2 U2 L2 = D2 R2 U D2 R2 U2' },
  { id: 'R3', example: 'R2 F2 L2 U R2 F2 L2 = L2 F2 R2 U L2 F2 R2' },
  { id: 'R4', example: 'U F2 B\' D2 F2 B U\' = B\' U F2 D2 F2 U\' B' },
  { id: 'R5', example: 'U B R F R\' B\' U\' = B U R F R\' U\' B\'' },
  { id: 'R6', example: 'U B L\' B\' L U = L U L\' B\' U B' },
  { id: 'R7', example: 'F\' U L F2 D = U F2 L D F\'' },
  { id: 'R8', example: 'B U\' B\' U R\' U = R\' U R\' F R F\'' },
  { id: 'R9', example: 'B D2 L B\' L F U2 = D2 F L B\' L U2 B' },
  /** A quarter turn, half turns and a quarter turn: a blockyfish with a slice that inserting a slice doesn't do. */
  { id: 'R10', example: 'R U2 R2 F2 L = L\' U2 L2 F2 R\'' },
] as const

export type ImprovementRule = typeof IMPROVEMENT_RULES[number]['id']
