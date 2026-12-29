import { createContext, use, type Dispatch } from 'react'
import type { GameAction, GameState, Phase } from './game/types.ts'
import type { DevicePrefs } from './storage/device.ts'

export type RoundStart = 'START' | 'NEXT_ROUND' | 'REMATCH'

export type Game = {
  state: GameState
  dispatch: Dispatch<GameAction>
  /** Zieht eine Runde und übergibt sie genau einmal an den Reducer. */
  startRound: (kind: RoundStart) => void
  prefs: DevicePrefs
  setPrefs: (prefs: DevicePrefs) => void
  openRules: () => void
}

export const GameContext = createContext<Game | null>(null)

export function useGame(): Game {
  const game = use(GameContext)
  if (!game) throw new Error('GameContext fehlt')
  return game
}

/** Eindeutiger Schritt für Fokus, Übergänge und Doppeltap-Sperre. */
export function stepKey(state: GameState): string {
  const { phase, round } = state
  const id = round?.deal.roundId ?? 'tisch'
  return `${id}:${describePhase(phase)}`
}

function describePhase(phase: Phase): string {
  // Offene und geschlossene Karte sind derselbe Bildschirm.
  if (phase.name === 'DEAL_GATE' || phase.name === 'DEAL_PRIVATE') return `DEAL:${phase.index}`
  if ('index' in phase) return `${phase.name}:${phase.index}`
  if (phase.name === 'REVEAL' || phase.name === 'SOLUTION') return `${phase.name}:${phase.stage}`
  return phase.name
}
