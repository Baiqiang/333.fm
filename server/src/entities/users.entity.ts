import { Exclude } from 'class-transformer'
import { Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm'

import { Competitions } from './competitions.entity'
import { LeagueDuels } from './league-duels.entity'
import { Submissions } from './submissions.entity'
import { UserInsertionFinders } from './user-insertion-finders.entity'
import { UserRoles } from './user-roles.entity'

export const SCRAMBLE_CUBE_MODES = ['always', 'finished', 'each'] as const

export type ScrambleCubeMode = (typeof SCRAMBLE_CUBE_MODES)[number]

export const CUBE_FACES = ['U', 'D', 'L', 'R', 'F', 'B'] as const

export type CubeFace = (typeof CUBE_FACES)[number]

export type CubeColors = Partial<Record<CubeFace, string>>

export interface UserPreferences {
  scrambleCubeMode?: ScrambleCubeMode
  cubeColors?: CubeColors
}

@Entity()
@Index(['source', 'sourceId'])
@Index(['source', 'wcaId'])
export class Users {
  @PrimaryGeneratedColumn()
  id: number

  @Column({ length: 255 })
  name: string

  @Column({ unique: true, length: 255 })
  @Exclude()
  email: string

  @Column({ length: 10 })
  wcaId: string

  @Column({ length: 255 })
  avatar: string

  @Column({ length: 255 })
  avatarThumb: string

  @Column()
  source: string

  @Column()
  sourceId: string

  @Column({ nullable: true })
  primaryUserId: number

  @Column({ type: 'json', nullable: true })
  @Exclude()
  preferences: UserPreferences | null

  @CreateDateColumn()
  createdAt: Date

  @UpdateDateColumn()
  updatedAt: Date

  @OneToMany(() => UserInsertionFinders, userInsertionFinders => userInsertionFinders.user)
  userInsertionFinders: UserInsertionFinders[]

  @OneToMany(() => UserRoles, userRoles => userRoles.user)
  roles: UserRoles[]

  @OneToMany(() => Competitions, competition => competition.user)
  competitions: Competitions[]

  @OneToMany(() => Submissions, submission => submission.user)
  submissions: Submissions[]

  @OneToMany(() => LeagueDuels, duel => duel.user1)
  duelsAsUser1: LeagueDuels[]

  practices: number
  practiceAttendees: number
}
