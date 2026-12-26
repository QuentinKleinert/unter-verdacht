import type { PlayerId } from '../game/types.ts'

/** Ungesendeter Entwurf. Lebt nur im Arbeitsspeicher und wird nach der Abgabe gelöscht. */
export type VoteDraft = {
  roundId: string
  voterId: PlayerId
  suspects: PlayerId[]
  text: string
  pass: boolean
}

export function emptyDraft(roundId: string, voterId: PlayerId): VoteDraft {
  return { roundId, voterId, suspects: [], text: '', pass: false }
}
