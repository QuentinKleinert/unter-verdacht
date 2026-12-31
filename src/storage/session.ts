import { z } from 'zod'
import { hasCategory, hasWord } from '../data/catalog.ts'
import { isValidAnswerText } from '../game/answers.ts'
import { expireClock } from '../game/clock.ts'
import { isRestorableDeal } from '../game/draw.ts'
import { isCardsOnly, isGameOver, toSnapshot } from '../game/reducer.ts'
import { isValidBallot } from '../game/scoring.ts'
import { isValidRoundLimit, isValidTalk, setupProblem } from '../game/setup.ts'
import type { GameState } from '../game/types.ts'
import type { SafeStorage } from './browser.ts'

export const SESSION_KEY = 'unter-verdacht:session:v1'

// Ohne Laufzeit-Codeerzeugung, damit die strenge Content-Security-Policy greift.
z.config({ jitless: true })

const id = z.string().min(1).max(64)
const count = z.number().int().nonnegative()

const talkMode = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('laps'), count: z.number() }),
  z.object({ kind: z.literal('timer'), seconds: z.number() }),
  z.object({ kind: z.literal('free') }),
  z.object({ kind: z.literal('cards') }),
])

const settings = z.object({
  impostorCount: count,
  roundLimit: count.nullable(),
  talk: talkMode,
  hints: z.enum(['none', 'starterOnly', 'word', 'wordWithStarter', 'sentence']),
  revealCategory: z.boolean(),
  categoryIds: z.array(id),
  draw: z.enum(['random', 'balanced']),
  scoring: z.boolean(),
  publicBallots: z.boolean(),
})

const clock = z.discriminatedUnion('status', [
  z.object({ status: z.literal('idle'), remainingMs: z.number().nonnegative() }),
  z.object({ status: z.literal('running'), deadlineMs: z.number() }),
  z.object({ status: z.literal('paused'), remainingMs: z.number().nonnegative() }),
  z.object({ status: z.literal('expired') }),
])

const round = z.object({
  deal: z.object({
    roundId: id,
    settings,
    wordId: id,
    impostorIds: z.array(id),
    firstSpeakerId: id,
    hintByImpostor: z.record(id, z.string().nullable()),
    hintIndex: count.nullable(),
    wordVersion: z.string().max(16).optional(),
  }),
  talk: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('laps'), lap: z.number().int().positive(), total: z.number().int() }),
    z.object({ kind: z.literal('timer'), clock }),
    z.object({ kind: z.literal('free') }),
    z.object({ kind: z.literal('cards') }),
  ]),
  ballots: z.array(
    z.object({ voterId: id, suspects: z.array(id), text: z.string().nullable() }),
  ),
  overrides: z.record(id, z.boolean()),
})

const result = z.object({
  roundId: id,
  wordId: id,
  winner: z.enum(['crew', 'impostors']).nullable(),
  firstSpeakerId: id,
  impostorIds: z.array(id),
  caughtIds: z.array(id),
  acceptedIds: z.array(id),
  hits: z.record(id, count),
  delta: z.record(id, count),
})

const plainPhase = <T extends string>(name: T) => z.object({ name: z.literal(name) })

// Private Phasen fehlen hier absichtlich. Ein gespeicherter Zustand ist immer verdeckt.
const phase = z.discriminatedUnion('name', [
  plainPhase('LOBBY'),
  z.object({ name: z.literal('DEAL_GATE'), index: count, seen: z.literal(false) }),
  plainPhase('TABLE_READY'),
  plainPhase('TALK'),
  plainPhase('DISCUSS'),
  z.object({ name: z.literal('VOTE_GATE'), index: count }),
  plainPhase('REVEAL_READY'),
  z.object({
    name: z.literal('REVEAL'),
    stage: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  }),
  plainPhase('ROUND_RESULT'),
  plainPhase('PLAY'),
  z.object({ name: z.literal('SOLUTION'), stage: z.union([z.literal(1), z.literal(2)]) }),
  plainPhase('BETWEEN_ROUNDS'),
  plainPhase('ROUND_VOIDED'),
  z.object({ name: z.literal('FINAL'), reason: z.enum(['complete', 'ended', 'group']) }),
])

const snapshot = z.object({
  schemaVersion: z.literal(1),
  phase,
  players: z.array(z.object({ id, name: z.string() })),
  settings,
  talkMemory: z.object({ count: z.number().int(), seconds: z.number().int() }),
  usedWordIds: z.array(id),
  lastWordId: id.nullable(),
  hintIndexByWord: z.record(id, count),
  recentHintsByWord: z.record(id, z.array(count)).optional(),
  results: z.array(result),
  round: round.nullable(),
  exampleSeen: z.boolean(),
  rulesSeen: z.boolean(),
  adjustment: z.object({ from: count, to: count, people: count }).nullable(),
})

const NEEDS_ROUND = new Set([
  'DEAL_GATE',
  'TABLE_READY',
  'TALK',
  'DISCUSS',
  'VOTE_GATE',
  'REVEAL_READY',
  'REVEAL',
  'ROUND_RESULT',
  'PLAY',
  'SOLUTION',
])

/** Diese Phasen gibt es nur bei „Nur Karten“. */
const CARDS_ONLY = new Set(['PLAY', 'SOLUTION'])

/** Prüft Zusammenhänge, die ein reines Schema nicht erkennt. */
function isCoherent(state: GameState): boolean {
  const { players, settings: rules, results, round: active, phase: current } = state
  const ids = players.map((player) => player.id)
  const known = new Set(ids)
  if (known.size !== ids.length) return false
  if (!rules.categoryIds.every(hasCategory)) return false
  if (!isValidTalk(rules.talk) || !isValidRoundLimit(rules.roundLimit)) return false
  if (!state.usedWordIds.every(hasWord)) return false
  if (state.lastWordId !== null && !hasWord(state.lastWordId)) return false

  for (const entry of results) {
    const people = [...entry.impostorIds, ...entry.caughtIds, ...entry.acceptedIds]
    if (!hasWord(entry.wordId) || !people.every((person) => known.has(person))) return false
    if (!ids.every((person) => entry.delta[person] !== undefined)) return false
    if ((entry.winner === null) !== isCardsOnly(rules)) return false
  }
  if (new Set(results.map((entry) => entry.roundId)).size !== results.length) return false

  if (current.name === 'LOBBY') return active === null
  if (setupProblem(players, rules) !== null) return false
  if (NEEDS_ROUND.has(current.name) !== (active !== null)) return false
  if (current.name === 'FINAL' && (results.length === 0 || isCardsOnly(rules))) return false
  if (!active) return true

  const { deal, ballots, talk } = active
  if (!isRestorableDeal(deal, ids) || !isValidTalk(deal.settings.talk)) return false
  if (deal.settings.talk.kind !== talk.kind) return false
  if (talk.kind === 'laps' && talk.lap > talk.total) return false
  const scored = results.some((entry) => entry.roundId === deal.roundId)
  if (scored !== (current.name === 'ROUND_RESULT' || CARDS_ONLY.has(current.name))) return false
  if (current.name !== 'DEAL_GATE' && CARDS_ONLY.has(current.name) !== isCardsOnly(deal.settings)) {
    return false
  }
  if (!scored && isGameOver(state)) return false

  const validBallots = ballots.every(
    (ballot, index) =>
      ballot.voterId === ids[index] &&
      isValidBallot(ballot, ids, deal.settings.impostorCount) &&
      (ballot.text === null || isValidAnswerText(ballot.text)),
  )
  if (!validBallots) return false

  switch (current.name) {
    case 'DEAL_GATE':
      return current.index < ids.length && ballots.length === 0
    case 'VOTE_GATE':
      return current.index < ids.length && ballots.length === current.index
    case 'REVEAL_READY':
    case 'REVEAL':
    case 'ROUND_RESULT':
      return ballots.length === ids.length
    default:
      return ballots.length === 0
  }
}

export function serializeSession(state: GameState): string {
  return JSON.stringify(toSnapshot(state))
}

export type LoadOutcome =
  | { status: 'none' }
  | { status: 'restored'; state: GameState }
  /** Bewusst ohne Details, damit keine Meldung ein Geheimnis verrät. */
  | { status: 'invalid' }

export function parseSession(raw: string | null, now: number): LoadOutcome {
  if (raw === null) return { status: 'none' }
  try {
    const parsed = snapshot.safeParse(JSON.parse(raw))
    if (!parsed.success) return { status: 'invalid' }
    const state = parsed.data as GameState
    if (!isCoherent(state)) return { status: 'invalid' }
    if (state.round?.talk.kind === 'timer') {
      const next = expireClock(state.round.talk.clock, now)
      return {
        status: 'restored',
        state: { ...state, round: { ...state.round, talk: { kind: 'timer', clock: next } } },
      }
    }
    return { status: 'restored', state }
  } catch {
    return { status: 'invalid' }
  }
}

export function loadSession(storage: SafeStorage, now: number): LoadOutcome {
  return parseSession(storage.read(SESSION_KEY), now)
}
