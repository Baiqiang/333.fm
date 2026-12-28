import type { ImprovementRule } from '@333fm/utils'
import { Column, Entity, Index, JoinColumn, OneToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm'

import { Submissions } from './submissions.entity'

export interface AnalysisInsert {
  /** One slice, or both of a double slice when their moves can't be told apart. */
  slices: ('M' | 'E' | 'S')[]
  /** Moves added to the solution, negative when more cancel than are inserted. */
  moves: number
  method: 'slice' | 'blockyfish'
}

export interface AnalysisStep {
  kind: 'seo' | 'drx' | 'htrx' | 'eo' | 'rzp' | 'dr' | 'htr' | 'finish' | 'other'
  normal: string
  inverse: string
  moves: number
  /** Cumulative moves after this step. */
  total: number
  label: string
  /** Moves cancelled with earlier steps: written `moves-cancelled/total`. */
  cancelled?: number
  /** Slice EO step: slice and axis, e.g. `E/FB`; unsolved finish: pieces left, e.g. `L3E`. */
  detail?: string
  /** Finish step that leaves pieces for insertions (e.g. L3E). */
  unsolved?: boolean
  /** Last step, leaving slices: how the submitted solution solves each, in order. */
  inserts?: AnalysisInsert[]
}

/** A shorter solution reached by inserting slice moves, leaving slices or replacing parts with equal sequences. */
export interface AnalysisImprovement {
  solution: string
  moves: number
  /** Moves of the submitted solution, after cancelling. */
  originalMoves: number
  steps: {
    /**
     * `leave`: half turns replaced by fewer that leave `slices`, which the next steps insert (a blockyfish).
     * Equal sequences: `replace` for the written identities, `halfNull` for half of a sequence that does nothing,
     * `blockySlice` for quarter turns around half turns (e.g. `R U2 R2 F2 L = L' U2 L2 F2 R'`). A step told
     * together with others that make up for it is `replace`, with all of their `methods`.
     */
    method: 'slice' | 'replace' | 'leave' | 'halfNull' | 'blockySlice'
    methods?: ('slice' | 'replace' | 'leave' | 'halfNull' | 'blockySlice')[]
    /** Families of the equal sequences used, numbered in `IMPROVEMENT_RULES`. */
    rules?: ImprovementRule[]
    slices?: ('M' | 'E' | 'S')[]
    /** The part of the solution that changes, and what it becomes after cancelling. */
    from: string
    to: string
    /** Moves of the solution after this step. */
    moves: number
  }[]
}

export interface AnalysisTrigger {
  moves: string
  setup: string
  /** Leading moves of a long DR line split off as RZP. */
  rzp?: string
  side: 'normal' | 'inverse'
}

@Entity()
@Index(['drCorners', 'drEdges'])
export class SubmissionAnalyses {
  @PrimaryColumn()
  submissionId: number

  @OneToOne(() => Submissions, { onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn()
  submission: Submissions

  @Column({ default: 0 })
  @Index()
  parserVersion: number

  @Column({ length: 16 })
  @Index()
  outcome: string

  @Column({ default: false })
  inverted: boolean

  @Column({ default: false })
  repaired: boolean

  @Column({ default: false })
  @Index()
  niss: boolean

  /** The EO step uses both the normal and the inverse scramble, e.g. `(R) F2 L`. */
  @Column({ default: false })
  @Index()
  eoNiss: boolean

  @Column({ length: 2, nullable: true, default: null })
  eoAxis: string | null

  @Column({ length: 2, nullable: true, default: null })
  drAxis: string | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  @Index()
  eoMoves: number | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  @Index()
  drMoves: number | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  htrMoves: number | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  finalMoves: number | null

  /** Raw corner subset of the DR, e.g. 4a2. */
  @Column({ length: 4, nullable: true, default: null })
  drCorners: string | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  drEdges: number | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  drQt: number | null

  /** HTR subset name of the DR, e.g. 4a2 or 2c3/6c3. */
  @Column({ length: 12, nullable: true, default: null })
  @Index()
  htrSubset: string | null

  @Column({ length: 12, nullable: true, default: null })
  htrGroup: string | null

  /** DRM after EO, e.g. 4c4e. */
  @Column({ length: 20, nullable: true, default: null })
  @Index()
  rzp: string | null

  /** ARM after EO: corners and edges digits, e.g. 21 for ARM-2c1e. */
  @Column({ length: 20, nullable: true, default: null })
  @Index()
  arm: string | null

  /** EO axis the DRM is measured with: the axis kept until DR. */
  @Column({ length: 2, nullable: true, default: null })
  drEoAxis: string | null

  /** NISS switch before the trigger: `eo`, `rzp` or `both`. */
  @Column({ length: 4, nullable: true, default: null })
  @Index()
  switchStage: string | null

  /** DRM/ARM on the new side when switching after EO. */
  @Column({ length: 8, nullable: true, default: null })
  eoSwitchDrm: string | null

  @Column({ length: 4, nullable: true, default: null })
  eoSwitchArm: string | null

  /** DRM/ARM on the trigger side when switching after RZP. */
  @Column({ length: 8, nullable: true, default: null })
  rzpSwitchDrm: string | null

  @Column({ length: 4, nullable: true, default: null })
  rzpSwitchArm: string | null

  @Column({ type: 'int', nullable: true, default: null })
  drCaseId: number | null

  @Column({ length: 64, nullable: true, default: null })
  @Index()
  triggerKey: string | null

  @Column({ type: 'json', nullable: true, default: null })
  trigger: AnalysisTrigger | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  triggerLength: number | null

  /** Setup + trigger moves on the trigger side, comparable with `optimalDr`. */
  @Column({ type: 'tinyint', nullable: true, default: null })
  drStepMoves: number | null

  /** Optimal DR from the RZP state (setup + trigger). */
  @Column({ type: 'tinyint', nullable: true, default: null })
  optimalDr: number | null

  /** Optimal DR from the user's EO, with NISS. `optimalDr` is the optimum from the RZP state (`drStepMoves`). */
  @Column({ type: 'tinyint', nullable: true, default: null })
  optimalEoDr: number | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  optimalHtr: number | null

  @Column({ type: 'tinyint', nullable: true, default: null })
  optimalHtrNiss: number | null

  /** Optimal half-turn finish from the user's HTR. */
  @Column({ type: 'tinyint', nullable: true, default: null })
  optimalHtrFinish: number | null

  /** Optimal finish from the user's DR. Null if not computed within the time limit. */
  @Column({ type: 'tinyint', nullable: true, default: null })
  optimalDrFinish: number | null

  /**
   * Shortest finish found from the user's DR that leaves the DR group or cancels into the skeleton, if shorter
   * than `optimalDrFinish`. Counted like `finalMoves - drMoves`; an upper bound, not a proven optimum.
   */
  @Column({ type: 'tinyint', nullable: true, default: null })
  optimalDrFinishFree: number | null

  @Column({ type: 'json', nullable: true, default: null })
  optimalSolutions: {
    htr?: string
    htrNiss?: string
    htrFinish?: string
    /** One optimal finish per slice-equivalence class, `htrFinish` first; capped, `htrFinishClasses` counts all. */
    htrFinishAll?: string[]
    htrFinishClasses?: number
    drFinish?: string
    drFinishAll?: string[]
    drFinishClasses?: number
    drFinishFree?: string
    dr?: string
  } | null

  /** `[...]` moves replaced through `[]->...` in the comment, already applied to the steps. */
  @Column({ type: 'json', nullable: true, default: null })
  replacements: { from: string; to: string }[] | null

  /** Null when no shorter solution was found; also hidden while the competition runs. */
  @Column({ type: 'json', nullable: true, default: null })
  improvement: AnalysisImprovement | null

  @Column({ type: 'json' })
  steps: AnalysisStep[]

  @UpdateDateColumn()
  updatedAt: Date
}
