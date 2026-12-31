import { getWord, wordsIn } from '../data/catalog.ts'
import { isAccepted, isValidAnswerText, matchesWord } from './answers.ts'
import { expireClock, extendClock, idleClock, pauseClock, runClock } from './clock.ts'
import { isConsistentDeal } from './draw.ts'
import { evaluateRound, isValidBallot, toResult, toUnscoredResult } from './scoring.ts'
import {
  defaultSettings,
  defaultTalkMemory,
  isValidTalk,
  maxImpostors,
  MIN_PLAYERS,
  setupProblem,
} from './setup.ts'
import type {
  ActiveRound,
  Deal,
  GameAction,
  GameState,
  Phase,
  PlayerId,
  Settings,
  TalkMode,
  TalkState,
} from './types.ts'

export function createInitialState(): GameState {
  return {
    schemaVersion: 1,
    phase: { name: 'LOBBY' },
    players: [],
    settings: structuredClone(defaultSettings),
    talkMemory: { ...defaultTalkMemory },
    usedWordIds: [],
    lastWordId: null,
    hintIndexByWord: {},
    results: [],
    round: null,
    exampleSeen: false,
    rulesSeen: false,
    adjustment: null,
  }
}

/** Zwischen zwei Spielrunden darf nur ein Teil der Regeln geändert werden. */
const BETWEEN_KEYS = ['categoryIds', 'hints', 'talk', 'revealCategory'] as const

function initialTalk(talk: TalkMode): TalkState {
  switch (talk.kind) {
    case 'laps':
      return { kind: 'laps', lap: 1, total: talk.count }
    case 'timer':
      return { kind: 'timer', clock: idleClock(talk.seconds) }
    case 'free':
      return { kind: 'free' }
    case 'cards':
      return { kind: 'cards' }
  }
}

function beginRound(state: GameState, deal: Deal): GameState {
  const hintIndexByWord =
    deal.hintIndex === null
      ? state.hintIndexByWord
      : { ...state.hintIndexByWord, [deal.wordId]: deal.hintIndex }
  let recentHintsByWord = state.recentHintsByWord
  if (deal.hintIndex !== null) {
    const { hints } = getWord(deal.wordId)
    const assigned = new Set(Object.values(deal.hintByImpostor))
    const recent = hints.flatMap((hint, i) => (assigned.has(hint) ? [i] : []))
    recentHintsByWord = { ...recentHintsByWord, [deal.wordId]: recent }
  }
  return {
    ...state,
    phase: { name: 'DEAL_GATE', index: 0, seen: false },
    usedWordIds: [...state.usedWordIds, deal.wordId],
    lastWordId: deal.wordId,
    hintIndexByWord,
    recentHintsByWord,
    exampleSeen: false,
    adjustment: null,
    round: { deal, talk: initialTalk(deal.settings.talk), ballots: [], overrides: {} },
  }
}

function canUseDeal(state: GameState, deal: Deal): boolean {
  return (
    setupProblem(state.players, state.settings) === null &&
    !state.usedWordIds.includes(deal.wordId) &&
    isConsistentDeal(
      deal,
      state.players.map((player) => player.id),
    )
  )
}

export function isCardsOnly(settings: Pick<Settings, 'talk'>): boolean {
  return settings.talk.kind === 'cards'
}

/** „Nur Karten“ läuft, bis die Gruppe aufhört. */
export function isGameOver(state: Pick<GameState, 'results' | 'settings'>): boolean {
  const { roundLimit } = state.settings
  return !isCardsOnly(state.settings) && roundLimit !== null && state.results.length >= roundLimit
}

/** Phasen, in denen die Runde vorbei ist, ihre Zuteilung aber noch gebraucht wird. */
const FINISHED: readonly Phase['name'][] = ['ROUND_RESULT', 'PLAY', 'SOLUTION']

/** Person, die laut Phase gerade das Gerät hat oder bekommt. */
export function activePlayerId(state: GameState): PlayerId | null {
  const { phase } = state
  return 'index' in phase ? (state.players[phase.index]?.id ?? null) : null
}

function withRound(state: GameState, patch: Partial<ActiveRound>, phase?: Phase): GameState {
  if (!state.round) return state
  return { ...state, round: { ...state.round, ...patch }, phase: phase ?? state.phase }
}

function lockPrivate(state: GameState): GameState {
  const { phase } = state
  if (phase.name === 'DEAL_PRIVATE') {
    return { ...state, phase: { name: 'DEAL_GATE', index: phase.index, seen: true } }
  }
  if (phase.name === 'VOTE_PRIVATE') {
    return { ...state, phase: { name: 'VOTE_GATE', index: phase.index } }
  }
  return state
}

function updateSettings(state: GameState, patch: Partial<Settings>): GameState {
  const { phase } = state
  let allowed: Partial<Settings>
  if (phase.name === 'LOBBY') {
    allowed = patch
  } else if (
    phase.name === 'BETWEEN_ROUNDS' ||
    phase.name === 'ROUND_VOIDED' ||
    phase.name === 'FINAL' ||
    FINISHED.includes(phase.name)
  ) {
    allowed = Object.fromEntries(
      Object.entries(patch).filter(([key]) => (BETWEEN_KEYS as readonly string[]).includes(key)),
    )
    // Mit und ohne Wertung lassen sich in einer Partie nicht mischen.
    if (allowed.talk && isCardsOnly({ talk: allowed.talk }) !== isCardsOnly(state.settings)) {
      delete allowed.talk
    }
  } else {
    return state
  }
  const settings = { ...state.settings, ...allowed }
  let { talkMemory } = state
  if (isValidTalk(settings.talk)) {
    if (settings.talk.kind === 'laps') talkMemory = { ...talkMemory, count: settings.talk.count }
    if (settings.talk.kind === 'timer') {
      talkMemory = { ...talkMemory, seconds: settings.talk.seconds }
    }
  }
  const adjustment = 'impostorCount' in allowed ? null : state.adjustment
  return { ...state, settings, talkMemory, adjustment }
}

function setPlayers(state: GameState, players: GameState['players']): GameState {
  if (state.phase.name !== 'LOBBY') return state
  const { impostorCount } = state.settings
  const limit = maxImpostors(players.length)
  // Nur eine ungültig gewordene Wahl wird gesenkt. Erhöht wird nie automatisch.
  if (players.length < MIN_PLAYERS || impostorCount <= limit) return { ...state, players }
  return {
    ...state,
    players,
    settings: { ...state.settings, impostorCount: limit },
    adjustment: { from: impostorCount, to: limit, people: players.length },
  }
}

export function reducer(state: GameState, action: GameAction): GameState {
  // Ereignisse einer alten Runde sind wirkungslos.
  if ('roundId' in action && action.roundId !== state.round?.deal.roundId) return state

  const { phase, round } = state
  switch (action.type) {
    case 'SET_PLAYERS':
      return setPlayers(state, action.players)

    case 'UPDATE_SETTINGS':
      return updateSettings(state, action.patch)

    case 'DISMISS_ADJUSTMENT':
      return state.adjustment ? { ...state, adjustment: null } : state

    case 'EXAMPLE_SEEN':
      return phase.name === 'LOBBY' && !state.exampleSeen ? { ...state, exampleSeen: true } : state

    case 'RULES_SEEN':
      return state.rulesSeen ? state : { ...state, rulesSeen: true }

    case 'START':
      if (phase.name !== 'LOBBY' || !canUseDeal(state, action.deal)) return state
      return beginRound({ ...state, results: [] }, action.deal)

    case 'NEXT_ROUND': {
      const waiting =
        phase.name === 'BETWEEN_ROUNDS' ||
        phase.name === 'ROUND_VOIDED' ||
        FINISHED.includes(phase.name)
      if (!waiting || isGameOver(state) || !canUseDeal(state, action.deal)) return state
      return beginRound(state, action.deal)
    }

    case 'REMATCH':
      if (phase.name !== 'FINAL' || !canUseDeal(state, action.deal)) return state
      return beginRound({ ...state, results: [] }, action.deal)

    case 'RESHUFFLE_WORDS': {
      if (round && !FINISHED.includes(phase.name)) return state
      const released = new Set(wordsIn(state.settings.categoryIds).map((word) => word.id))
      return { ...state, usedWordIds: state.usedWordIds.filter((id) => !released.has(id)) }
    }

    case 'FORGET_WORDS':
      if (phase.name !== 'LOBBY') return state
      return { ...state, usedWordIds: [], lastWordId: null }

    case 'OPEN_GATE': {
      if (phase.name !== 'VOTE_GATE') return state
      if (activePlayerId(state) !== action.playerId) return state
      return { ...state, phase: { name: 'VOTE_PRIVATE', index: phase.index } }
    }

    case 'CARD_OPEN':
      if (phase.name !== 'DEAL_GATE') return state
      if (activePlayerId(state) !== action.playerId) return state
      return { ...state, phase: { ...phase, name: 'DEAL_PRIVATE' } }

    case 'CARD_CLOSE':
      if (phase.name !== 'DEAL_PRIVATE') return state
      if (activePlayerId(state) !== action.playerId) return state
      return lockPrivate(state)

    case 'PASS': {
      if (phase.name !== 'DEAL_GATE' || !phase.seen) return state
      if (activePlayerId(state) !== action.playerId) return state
      const next = phase.index + 1
      if (next < state.players.length) {
        return { ...state, phase: { name: 'DEAL_GATE', index: next, seen: false } }
      }
      if (!round || !isCardsOnly(round.deal.settings)) {
        return { ...state, phase: { name: 'TABLE_READY' } }
      }
      // Ab hier zählt die Runde als gespielt, damit Rollen und Startperson weiter gerecht wechseln.
      const ids = state.players.map((player) => player.id)
      return {
        ...state,
        results: [...state.results, toUnscoredResult(round.deal, ids)],
        phase: { name: 'PLAY' },
      }
    }

    case 'SHOW_SOLUTION': {
      const current = phase.name === 'PLAY' ? 0 : phase.name === 'SOLUTION' ? phase.stage : null
      if (current === null || action.to !== current + 1) return state
      return { ...state, phase: { name: 'SOLUTION', stage: action.to } }
    }

    case 'BEGIN':
      return phase.name === 'TABLE_READY' ? { ...state, phase: { name: 'TALK' } } : state

    case 'LAP_DONE': {
      if (phase.name !== 'TALK' || round?.talk.kind !== 'laps') return state
      const { talk } = round
      if (talk.lap !== action.lap) return state
      if (talk.lap >= talk.total) return { ...state, phase: { name: 'DISCUSS' } }
      return withRound(state, { talk: { ...talk, lap: talk.lap + 1 } })
    }

    case 'TIMER_START':
    case 'TIMER_PAUSE':
    case 'TIMER_EXPIRE':
    case 'TIMER_EXTEND': {
      if (phase.name !== 'TALK' || round?.talk.kind !== 'timer') return state
      const step = {
        TIMER_START: runClock,
        TIMER_PAUSE: pauseClock,
        TIMER_EXPIRE: expireClock,
        TIMER_EXTEND: extendClock,
      }[action.type]
      const clock = step(round.talk.clock, action.now)
      return clock === round.talk.clock ? state : withRound(state, { talk: { kind: 'timer', clock } })
    }

    case 'FINISH_TALK': {
      if (phase.name !== 'TALK' || !round) return state
      const talk: TalkState =
        round.talk.kind === 'timer'
          ? { kind: 'timer', clock: pauseClock(round.talk.clock, action.now) }
          : round.talk
      return withRound(state, { talk }, { name: 'DISCUSS' })
    }

    case 'STEP_BACK':
      if (phase.name === 'DISCUSS') return { ...state, phase: { name: 'TALK' } }
      if (phase.name === 'VOTE_GATE' && phase.index === 0 && round?.ballots.length === 0) {
        return { ...state, phase: { name: 'DISCUSS' } }
      }
      return state

    case 'OPEN_VOTE':
      return phase.name === 'DISCUSS' ? { ...state, phase: { name: 'VOTE_GATE', index: 0 } } : state

    case 'SUBMIT_BALLOT': {
      if (phase.name !== 'VOTE_PRIVATE' || !round) return state
      const { ballot } = action
      const ids = state.players.map((player) => player.id)
      if (activePlayerId(state) !== ballot.voterId) return state
      if (round.ballots.some((other) => other.voterId === ballot.voterId)) return state
      if (!isValidBallot(ballot, ids, round.deal.settings.impostorCount)) return state
      if (ballot.text !== null && !isValidAnswerText(ballot.text)) return state
      const next = phase.index + 1
      return withRound(
        state,
        {
          ballots: [
            ...round.ballots,
            {
              voterId: ballot.voterId,
              suspects: [...ballot.suspects],
              text: ballot.text === null ? null : ballot.text.trim(),
            },
          ],
        },
        next < ids.length ? { name: 'VOTE_GATE', index: next } : { name: 'REVEAL_READY' },
      )
    }

    case 'REVEAL_NEXT': {
      if (!round || round.ballots.length !== state.players.length) return state
      const current = phase.name === 'REVEAL_READY' ? 0 : phase.name === 'REVEAL' ? phase.stage : null
      if (current === null || action.to !== current + 1) return state
      return { ...state, phase: { name: 'REVEAL', stage: action.to } }
    }

    case 'SET_ACCEPTED': {
      if (phase.name !== 'REVEAL' || phase.stage !== 3 || !round) return state
      const { playerId, accepted } = action
      const ballot = round.ballots.find((entry) => entry.voterId === playerId)
      if (!ballot || ballot.text === null || !round.deal.impostorIds.includes(playerId)) return state
      const word = getWord(round.deal.wordId)
      if (isAccepted(ballot, word, round.overrides[playerId]) === accepted) return state
      const overrides = { ...round.overrides }
      if (matchesWord(ballot.text, word) === accepted) delete overrides[playerId]
      else overrides[playerId] = accepted
      return withRound(state, { overrides })
    }

    case 'CONFIRM_SCORE': {
      if (phase.name !== 'REVEAL' || phase.stage !== 3 || !round) return state
      const { deal, ballots, overrides } = round
      if (state.results.some((result) => result.roundId === deal.roundId)) return state
      const evaluation = evaluateRound({
        playerIds: state.players.map((player) => player.id),
        impostorIds: deal.impostorIds,
        word: getWord(deal.wordId),
        ballots,
        overrides,
        scoring: deal.settings.scoring,
      })
      return {
        ...state,
        results: [...state.results, toResult(deal, evaluation)],
        phase: { name: 'ROUND_RESULT' },
      }
    }

    case 'LEAVE_RESULT':
      if (phase.name !== 'ROUND_RESULT') return state
      // Ab hier braucht die Oberfläche keine Stimmzettel und Tipps mehr.
      return {
        ...state,
        round: null,
        phase: isGameOver(state) ? { name: 'FINAL', reason: 'complete' } : { name: 'BETWEEN_ROUNDS' },
      }

    case 'VOID_ROUND':
      if (!round || phase.name === 'ROUND_RESULT') return state
      return {
        ...state,
        results: state.results.filter((result) => result.roundId !== round.deal.roundId),
        round: null,
        phase: { name: 'ROUND_VOIDED' },
      }

    case 'END_GAME': {
      const between =
        phase.name === 'BETWEEN_ROUNDS' ||
        phase.name === 'ROUND_VOIDED' ||
        FINISHED.includes(phase.name)
      if (!between) return state
      // Ohne Wertung gibt es keinen Endstand.
      if (isCardsOnly(state.settings)) {
        return { ...state, results: [], round: null, phase: { name: 'LOBBY' } }
      }
      return {
        ...state,
        round: null,
        phase: state.results.length === 0 ? { name: 'LOBBY' } : { name: 'FINAL', reason: action.reason },
      }
    }

    case 'TO_LOBBY':
      if (phase.name !== 'FINAL') return state
      return { ...state, results: [], round: null, phase: { name: 'LOBBY' } }

    case 'LOCK_PRIVATE':
      return lockPrivate(state)

    case 'RESTORE':
      return lockPrivate(action.state)
  }
}

/** Form, in der ein Zustand gespeichert werden darf: nie mit offener privater Ansicht. */
export function toSnapshot(state: GameState): GameState {
  const locked = lockPrivate(state)
  if (locked.phase.name !== 'DEAL_GATE' || !locked.phase.seen) return locked
  return { ...locked, phase: { ...locked.phase, seen: false } }
}
