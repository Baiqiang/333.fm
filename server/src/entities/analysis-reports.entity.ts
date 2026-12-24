import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm'

import { Submissions } from './submissions.entity'
import { Users } from './users.entity'

/** A user's report that the step analysis of a submission is inaccurate. */
@Entity()
@Unique(['submissionId', 'userId'])
export class AnalysisReports {
  @PrimaryGeneratedColumn()
  id: number

  @Column()
  @Index()
  submissionId: number

  @ManyToOne(() => Submissions, { onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  submission: Submissions

  @Column()
  userId: number

  @ManyToOne(() => Users, { onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  user: Users

  /** Parser version of the analysis when reported, to tell whether a later version may have fixed it. */
  @Column({ default: 0 })
  parserVersion: number

  @Column({ length: 500, default: '' })
  note: string

  /** Marked by an admin; reporting again reopens it. */
  @Column({ default: false })
  resolved: boolean

  @CreateDateColumn()
  @Index()
  createdAt: Date

  @UpdateDateColumn()
  updatedAt: Date
}
