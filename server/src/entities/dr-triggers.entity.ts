import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'

export interface DRTriggerSolution {
  length: number
  eoBreaking: boolean
  trigger: number
  solution: string
}

@Entity()
@Index(['rzp', 'optimalMoves'])
export class DRTriggers {
  @PrimaryGeneratedColumn()
  id: number

  @Column()
  @Index()
  caseId: number

  /** `drCoordinate` of the case state, for looking up a case from a cube. */
  @Column({ type: 'int', nullable: true, default: null })
  @Index()
  coord: number | null

  @Column({ length: 20 })
  @Index()
  rzp: string

  @Column({ length: 20 })
  @Index()
  arm: string

  @Column({ default: 0 })
  pairs: number

  /** `drPairsOf` of the case state; a long pair also counts as two short pairs, so `shortPairs` equals `pairs`. */
  @Column({ type: 'tinyint', nullable: true, default: null })
  shortPairs: number | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  longPairs: number | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  hollowPairs: number | null

  /** `eSliceLayoutOf` of the case state: `fb`, `rl` or `x`, null unless 2 E-slice edges are bad. */
  @Column({ length: 2, nullable: true, default: null })
  sliceLayout: string | null

  @Column({ length: 50, nullable: true, default: null })
  tetrad: string | null

  @Column({ length: 50, nullable: true, default: null })
  corners: string | null

  @Column({ default: 0 })
  @Index()
  optimalMoves: number

  @Column({ default: false })
  eoBreaking: boolean

  @Column({ default: false })
  eoBreakingOnly: boolean

  @Column({ type: 'json' })
  solutions: DRTriggerSolution[]

  @Column({ length: 32, nullable: true, default: null })
  @Index()
  symmetryGroup: string | null

  @Column({ default: false })
  @Index()
  isSymmetryRepresentative: boolean

  @CreateDateColumn()
  createdAt: Date
}
