import type { Alliance } from './field.ts'
import type { State } from './index.ts'

export const periods = ['Free', 'Auto', 'Transition', 'Teleop', 'Settling', 'Complete'] as const
export type Period = (typeof periods)[number]
export interface CompetitionEvent {
  tick: number
  action: string
  piece?: string
  target: string
  alliance: Alliance
  ruleset: string
  points: number
  status: 'estimate' | 'supported' | 'observation' | 'unresolved'
}
export interface Practice {
  tick: number
  ruleset: string
  period: Period
  remaining: number
  alliance: Alliance
  total: number
  estimate: number
  candidates: string[]
  events: CompetitionEvent[]
  still: number
  unresolved: boolean
}
// Executable rules are supplied by trusted application code, never a package.
export type Rules = (frame: State, previous?: Practice) => Practice
