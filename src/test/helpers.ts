import { createId, drawRound, type Rng } from '../game/draw.ts'
import { activePlayerId, createInitialState, reducer } from '../game/reducer.ts'
import type { Ballot, Deal, GameAction, GameState, Player, Settings } from '../game/types.ts'

/** Reproduzierbarer Zufall (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Feste Folge von Zufallswerten. */
export function fixedRng(...values: number[]): Rng {
  let i = 0
  return () => {
    const value = values[i]
    if (value === undefined) throw new Error('Zu wenige Zufallswerte im Test')
    i += 1
    return value
  }
}

export function people(count: number): Player[] {
  return Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Person ${i + 1}` }))
}

export const family: Player[] = [
  { id: 'A', name: 'Anna' },
  { id: 'B', name: 'Ben' },
  { id: 'C', name: 'Cem' },
  { id: 'D', name: 'Dana' },
  { id: 'E', name: 'Emil' },
]

export function lobby(players: Player[], patch: Partial<Settings> = {}): GameState {
  let state = createInitialState()
  state = reducer(state, { type: 'SET_PLAYERS', players })
  return reducer(state, { type: 'UPDATE_SETTINGS', patch })
}

export function deal(state: GameState, rng: Rng, override: Partial<Deal> = {}): Deal {
  const outcome = drawRound(state, createId('t'), rng)
  if (!outcome.ok) throw new Error('Wortvorrat erschöpft')
  return { ...outcome.deal, ...override }
}

export function run(state: GameState, ...actions: GameAction[]): GameState {
  return actions.reduce(reducer, state)
}

export function roundId(state: GameState): string {
  return state.round!.deal.roundId
}

export function dealAllCards(start: GameState): GameState {
  let state = start
  while (state.phase.name === 'DEAL_GATE') {
    const event = { roundId: roundId(state), playerId: activePlayerId(state)! }
    state = run(
      state,
      { type: 'OPEN_GATE', ...event },
      { type: 'CARD_OPEN', ...event },
      { type: 'CARD_CLOSE', ...event },
      { type: 'PASS', ...event },
    )
  }
  return state
}

export function talkToVote(start: GameState): GameState {
  const id = roundId(start)
  return run(
    start,
    { type: 'BEGIN', roundId: id },
    { type: 'FINISH_TALK', roundId: id, now: 0 },
    { type: 'OPEN_VOTE', roundId: id },
  )
}

export function submit(state: GameState, ballot: Ballot): GameState {
  const id = roundId(state)
  return run(
    state,
    { type: 'OPEN_GATE', roundId: id, playerId: ballot.voterId },
    { type: 'SUBMIT_BALLOT', roundId: id, ballot },
  )
}

/** Gültiger Stimmzettel: die nächsten k Personen im Kreis. */
export function simpleBallot(state: GameState, voterId: string, text: string | null): Ballot {
  const ids = state.players.map((player) => player.id)
  const seat = ids.indexOf(voterId)
  const k = state.round!.deal.settings.impostorCount
  return {
    voterId,
    suspects: Array.from({ length: k }, (_, i) => ids[(seat + 1 + i) % ids.length]!),
    text,
  }
}

export function voteAll(start: GameState): GameState {
  return start.players.reduce(
    (state, player) => submit(state, simpleBallot(state, player.id, 'Zugabe')),
    start,
  )
}

export function revealAndConfirm(state: GameState): GameState {
  const id = roundId(state)
  return run(
    state,
    { type: 'REVEAL_NEXT', roundId: id, to: 1 },
    { type: 'REVEAL_NEXT', roundId: id, to: 2 },
    { type: 'REVEAL_NEXT', roundId: id, to: 3 },
    { type: 'CONFIRM_SCORE', roundId: id },
  )
}

export function playRound(start: GameState): GameState {
  return revealAndConfirm(voteAll(talkToVote(dealAllCards(start))))
}
