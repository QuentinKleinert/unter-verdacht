import { describe, expect, it } from 'vitest'
import { activePlayerId, createInitialState, reducer } from '../src/game/reducer.ts'
import { matchPreset, maxImpostors, presets, setupProblem } from '../src/game/setup.ts'
import { standings, teamScore } from '../src/game/scoring.ts'
import type { GameAction, GameState, Settings } from '../src/game/types.ts'
import {
  deal,
  dealAllCards,
  family,
  lobby,
  people,
  playRound,
  revealAndConfirm,
  roundId,
  run,
  seededRng,
  simpleBallot,
  submit,
  talkToVote,
  voteAll,
} from '../src/test/helpers.ts'

const started = (players = family, patch: Partial<Settings> = {}, seed = 1) => {
  const state = lobby(players, patch)
  return run(state, { type: 'START', deal: deal(state, seededRng(seed)) })
}

describe('Gruppe und Einstellungen', () => {
  it('begrenzt die Impostoren nach Gruppengröße', () => {
    expect([3, 4, 5, 6, 7, 8, 9, 10].map(maxImpostors)).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
  })

  it('startet nicht mit zwei Personen und nennt die Abhilfe', () => {
    const state = lobby(people(2))
    expect(setupProblem(state.players, state.settings)).toBe('Noch 1 Person hinzufügen')
    const legal = deal(lobby(people(3)), seededRng(1))
    expect(reducer(state, { type: 'START', deal: legal })).toBe(state)
    expect(setupProblem([], state.settings)).toBe('Noch 3 Personen hinzufügen')
    expect(setupProblem(people(3), { ...state.settings, categoryIds: [] })).toBe(
      'Wähle mindestens eine Kategorie',
    )
    expect(setupProblem(people(3), { ...state.settings, impostorCount: 2 })).toBe(
      'Wähle höchstens 1 Impostor',
    )
  })

  it('senkt nur eine ungültige Impostor-Zahl und erhöht sie nie', () => {
    let state = lobby(people(7), { impostorCount: 3 })
    state = run(state, { type: 'SET_PLAYERS', players: people(6) })
    expect(state.settings.impostorCount).toBe(2)
    expect(state.adjustment).toEqual({ from: 3, to: 2, people: 6 })
    state = run(state, { type: 'SET_PLAYERS', players: people(12) })
    expect(state.settings.impostorCount).toBe(2)
  })

  it('Schnellwahlen ändern nur ihre Felder', () => {
    const base = lobby(people(8), {
      impostorCount: 3,
      scoring: false,
      draw: 'random',
      revealCategory: true,
    })
    expect(matchPreset(base.settings)).toBeNull()
    for (const preset of presets) {
      const state = run(base, { type: 'UPDATE_SETTINGS', patch: preset.patch })
      expect(matchPreset(state.settings)).toBe(preset.id)
      expect(state.settings).toMatchObject({ impostorCount: 3, scoring: false, draw: 'random' })
      expect(state.settings.revealCategory).toBe(false)
      expect(state.players).toBe(base.players)
    }
  })

  it('merkt sich gültige Umläufe und Zeiten beim Moduswechsel', () => {
    const state = run(
      lobby(family),
      { type: 'UPDATE_SETTINGS', patch: { talk: { kind: 'laps', count: 4 } } },
      { type: 'UPDATE_SETTINGS', patch: { talk: { kind: 'timer', seconds: 77 } } },
      { type: 'UPDATE_SETTINGS', patch: { talk: { kind: 'free' } } },
    )
    expect(state.talkMemory).toEqual({ count: 4, seconds: 77 })
  })

  it('lässt zwischen den Runden nur einen Teil der Regeln zu', () => {
    let state = playRound(started())
    state = run(state, { type: 'LEAVE_RESULT', roundId: roundId(state) })
    const next = run(state, {
      type: 'UPDATE_SETTINGS',
      patch: { impostorCount: 2, roundLimit: 1, scoring: false, hints: 'none', revealCategory: true },
    })
    expect(next.settings).toMatchObject({
      impostorCount: 1,
      roundLimit: 10,
      scoring: true,
      hints: 'none',
      revealCategory: true,
    })
  })
})

describe('Karten weitergeben', () => {
  it('verlangt richtige Person, Sichtung und geschlossene Karte', () => {
    let state = started()
    const id = roundId(state)
    const anna = { roundId: id, playerId: 'A' }
    const ben = { roundId: id, playerId: 'B' }
    expect(reducer(state, { type: 'OPEN_GATE', ...ben })).toBe(state)
    state = run(state, { type: 'OPEN_GATE', ...anna })
    expect(state.phase).toEqual({ name: 'DEAL_PRIVATE', index: 0, seen: false, open: false })
    expect(reducer(state, { type: 'PASS', ...anna })).toBe(state)
    state = run(state, { type: 'CARD_OPEN', ...anna })
    expect(reducer(state, { type: 'PASS', ...anna })).toBe(state)
    state = run(state, { type: 'CARD_CLOSE', ...anna })
    expect(reducer(state, { type: 'PASS', ...ben })).toBe(state)
    state = run(state, { type: 'PASS', ...anna })
    expect(state.phase).toEqual({ name: 'DEAL_GATE', index: 1, seen: false })
    // Doppeltap: das veraltete Ereignis von Anna überspringt Ben nicht.
    expect(reducer(state, { type: 'PASS', ...anna })).toBe(state)
    expect(reducer(state, { type: 'OPEN_GATE', ...anna })).toBe(state)
  })

  it('sperrt private Ansichten und behält die Zuteilung', () => {
    let state = started()
    const anna = { roundId: roundId(state), playerId: 'A' }
    const before = state.round
    state = run(state, { type: 'OPEN_GATE', ...anna }, { type: 'CARD_OPEN', ...anna })
    state = run(state, { type: 'LOCK_PRIVATE' }, { type: 'LOCK_PRIVATE' })
    expect(state.phase).toEqual({ name: 'DEAL_GATE', index: 0, seen: true })
    expect(state.round).toBe(before)
  })

  it('führt nach der letzten Karte zur Tischmitte, auch bei 50 Personen', () => {
    for (const n of [3, 5, 8, 20, 50]) {
      expect(dealAllCards(started(people(n))).phase).toEqual({ name: 'TABLE_READY' })
    }
  })
})

describe('Gespräch', () => {
  it('zählt Umläufe und ignoriert Doppeltaps', () => {
    let state = dealAllCards(started())
    const id = roundId(state)
    state = run(state, { type: 'BEGIN', roundId: id })
    state = run(state, { type: 'LAP_DONE', roundId: id, lap: 1 }, { type: 'LAP_DONE', roundId: id, lap: 1 })
    expect(state.round?.talk).toEqual({ kind: 'laps', lap: 2, total: 2 })
    expect(state.phase.name).toBe('TALK')
    state = run(state, { type: 'LAP_DONE', roundId: id, lap: 2 })
    expect(state.phase.name).toBe('DISCUSS')
    state = run(state, { type: 'STEP_BACK', roundId: id })
    expect(state.phase.name).toBe('TALK')
    expect(state.round?.talk).toEqual({ kind: 'laps', lap: 2, total: 2 })
  })

  it('pausiert die Uhr beim Wechsel zur Diskussion', () => {
    let state = dealAllCards(started(family, { talk: { kind: 'timer', seconds: 60 } }))
    const id = roundId(state)
    state = run(
      state,
      { type: 'BEGIN', roundId: id },
      { type: 'TIMER_START', roundId: id, now: 0 },
      { type: 'FINISH_TALK', roundId: id, now: 20_000 },
      { type: 'STEP_BACK', roundId: id },
    )
    expect(state.round?.talk).toEqual({
      kind: 'timer',
      clock: { status: 'paused', remainingMs: 40_000 },
    })
  })

  it('läuft genau einmal ab und wechselt dabei nicht die Phase', () => {
    let state = dealAllCards(started(family, { talk: { kind: 'timer', seconds: 15 } }))
    const id = roundId(state)
    state = run(state, { type: 'BEGIN', roundId: id }, { type: 'TIMER_START', roundId: id, now: 0 })
    const expired = run(state, { type: 'TIMER_EXPIRE', roundId: id, now: 15_000 })
    expect(expired.phase.name).toBe('TALK')
    expect(reducer(expired, { type: 'TIMER_EXPIRE', roundId: id, now: 16_000 })).toBe(expired)
  })

  it('erlaubt den Rückweg nur vor dem ersten Stimmzettel', () => {
    let state = talkToVote(dealAllCards(started()))
    const id = roundId(state)
    expect(reducer(state, { type: 'STEP_BACK', roundId: id }).phase.name).toBe('DISCUSS')
    state = submit(state, simpleBallot(state, 'A', 'Salz'))
    expect(reducer(state, { type: 'STEP_BACK', roundId: id })).toBe(state)
  })
})

describe('Stimmzettel', () => {
  const ready = () => {
    const state = talkToVote(dealAllCards(started(people(6), { impostorCount: 2 })))
    return run(state, { type: 'OPEN_GATE', roundId: roundId(state), playerId: 'p1' })
  }

  it.each([
    ['Selbstwahl', ['p1', 'p2'], 'x'],
    ['fremde ID', ['p2', 'p99'], 'x'],
    ['doppelte Ziele', ['p2', 'p2'], 'x'],
    ['zu viele Namen', ['p2', 'p3', 'p4'], 'x'],
    ['zu wenige Namen', ['p2'], 'x'],
    ['leerer Text', ['p2', 'p3'], '   '],
    ['zu langer Text', ['p2', 'p3'], 'x'.repeat(61)],
  ])('weist %s ab', (_, suspects, text) => {
    const state = ready()
    const action: GameAction = {
      type: 'SUBMIT_BALLOT',
      roundId: roundId(state),
      ballot: { voterId: 'p1', suspects, text },
    }
    expect(reducer(state, action)).toBe(state)
  })

  it('nimmt einen Pass an und lehnt doppelte oder fremde Abgaben ab', () => {
    let state = ready()
    const id = roundId(state)
    const ballot = { voterId: 'p1', suspects: ['p2', 'p3'], text: null }
    state = run(state, { type: 'SUBMIT_BALLOT', roundId: id, ballot })
    expect(state.phase).toEqual({ name: 'VOTE_GATE', index: 1 })
    expect(reducer(state, { type: 'SUBMIT_BALLOT', roundId: id, ballot })).toBe(state)
    state = run(state, { type: 'OPEN_GATE', roundId: id, playerId: 'p2' })
    expect(reducer(state, { type: 'SUBMIT_BALLOT', roundId: id, ballot })).toBe(state)
    expect(state.round?.ballots).toEqual([ballot])
  })

  it('gibt die Auflösung erst nach allen Stimmzetteln frei', () => {
    let state = talkToVote(dealAllCards(started()))
    const id = roundId(state)
    for (const player of state.players) {
      expect(reducer(state, { type: 'REVEAL_NEXT', roundId: id, to: 1 })).toBe(state)
      state = submit(state, simpleBallot(state, player.id, 'Zugabe'))
    }
    expect(state.phase.name).toBe('REVEAL_READY')
    expect(reducer(state, { type: 'REVEAL_NEXT', roundId: id, to: 2 })).toBe(state)
    expect(reducer(state, { type: 'REVEAL_NEXT', roundId: id, to: 1 }).phase).toEqual({
      name: 'REVEAL',
      stage: 1,
    })
  })
})

describe('Wertung', () => {
  /** Einführungsrunde aus dem Briefing mit Cem als Impostor. */
  const situationA = (guess: string | null): GameState => {
    const base = lobby(family)
    let state = run(base, {
      type: 'START',
      deal: deal(base, seededRng(1), {
        wordId: 'film-01',
        impostorIds: ['C'],
        firstSpeakerId: 'C',
        hintByImpostor: { C: 'Am Boden bleiben oft harte Reste.' },
        hintIndex: null,
      }),
    })
    state = talkToVote(dealAllCards(state))
    const suspects = { A: 'C', B: 'C', C: 'B', D: 'B', E: 'C' }
    for (const [voterId, target] of Object.entries(suspects)) {
      const text = voterId === 'C' ? guess : 'Zugabe'
      state = submit(state, { voterId, suspects: [target], text })
    }
    return state
  }

  it('Situation A mit „Chips“, danach Popcorn per Gruppenentscheid', () => {
    let state = situationA('Popkorn')
    const id = roundId(state)
    state = run(
      state,
      { type: 'REVEAL_NEXT', roundId: id, to: 1 },
      { type: 'REVEAL_NEXT', roundId: id, to: 2 },
    )
    const early: GameAction = { type: 'SET_ACCEPTED', roundId: id, playerId: 'C', accepted: true }
    expect(reducer(state, early)).toBe(state)
    expect(reducer(state, { type: 'CONFIRM_SCORE', roundId: id })).toBe(state)
    state = run(state, { type: 'REVEAL_NEXT', roundId: id, to: 3 })
    const crew = run(state, { type: 'CONFIRM_SCORE', roundId: id })
    expect(crew.results[0]).toMatchObject({
      winner: 'crew',
      delta: { A: 3, B: 3, C: 0, D: 1, E: 3 },
    })
    state = run(state, early)
    expect(state.round?.overrides).toEqual({ C: true })
    expect(state.round?.ballots.find((b) => b.voterId === 'C')?.text).toBe('Popkorn')
    const rescued = run(state, { type: 'CONFIRM_SCORE', roundId: id })
    expect(rescued.results[0]).toMatchObject({
      winner: 'impostors',
      delta: { A: 2, B: 2, C: 3, D: 0, E: 2 },
    })
    // Zurück zum Vorschlag der App löscht die Entscheidung.
    expect(run(state, { ...early, accepted: false }).round?.overrides).toEqual({})
  })

  it('lässt einen Pass nicht zu einer Lösung werden', () => {
    let state = situationA(null)
    const id = roundId(state)
    state = run(
      state,
      { type: 'REVEAL_NEXT', roundId: id, to: 1 },
      { type: 'REVEAL_NEXT', roundId: id, to: 2 },
      { type: 'REVEAL_NEXT', roundId: id, to: 3 },
    )
    expect(
      reducer(state, { type: 'SET_ACCEPTED', roundId: id, playerId: 'C', accepted: true }),
    ).toBe(state)
  })

  it('wertet jede Runde genau einmal', () => {
    const state = revealAndConfirm(voteAll(talkToVote(dealAllCards(started()))))
    const id = roundId(state)
    expect(state.phase.name).toBe('ROUND_RESULT')
    expect(reducer(state, { type: 'CONFIRM_SCORE', roundId: id })).toBe(state)
    expect(reducer(state, { type: 'VOID_ROUND', roundId: id })).toBe(state)
    expect(state.results).toHaveLength(1)
  })

  it('erreicht nach zehn Wertungen genau einmal das Finale und kennt keine elfte Runde', () => {
    const rng = seededRng(42)
    let state = started()
    for (let i = 1; i <= 10; i += 1) {
      state = playRound(state)
      expect(state.results).toHaveLength(i)
      if (i < 10) state = run(state, { type: 'NEXT_ROUND', deal: deal(state, rng) })
    }
    expect(reducer(state, { type: 'NEXT_ROUND', deal: deal(state, rng) })).toBe(state)
    state = run(state, { type: 'LEAVE_RESULT', roundId: roundId(state) })
    expect(state.phase).toEqual({ name: 'FINAL', reason: 'complete' })
    expect(state.round).toBeNull()
    expect(new Set(state.usedWordIds).size).toBe(10)

    const used = state.usedWordIds
    const rematch = run(state, { type: 'REMATCH', deal: deal(state, rng) })
    expect(rematch.results).toEqual([])
    expect(rematch.usedWordIds).toHaveLength(11)
    expect(used).not.toContain(rematch.round!.deal.wordId)
    expect(rematch.phase).toEqual({ name: 'DEAL_GATE', index: 0, seen: false })
  })

  it('führt ohne Punkte weiter Teamsieg und Rollenstatistik', () => {
    const state = playRound(started(family, { scoring: false }))
    expect(standings(state.players, state.results).every((row) => row.total === 0)).toBe(true)
    const score = teamScore(state.results)
    expect(score.crew + score.impostors).toBe(1)
    expect(state.results[0]!.impostorIds).toHaveLength(1)
  })
})

describe('Abbruch und Ende', () => {
  it('ersetzt eine Runde ohne Punkte, Rundenzahl oder altes Wort', () => {
    const rng = seededRng(4)
    let state = playRound(started())
    state = run(state, { type: 'NEXT_ROUND', deal: deal(state, rng) })
    state = talkToVote(dealAllCards(state))
    state = submit(state, simpleBallot(state, 'A', 'Geheimtext'))
    const oldRound = state.round!.deal
    state = run(state, { type: 'VOID_ROUND', roundId: oldRound.roundId })
    expect(state.phase.name).toBe('ROUND_VOIDED')
    expect(JSON.stringify(state)).not.toContain('Geheimtext')
    expect(state.results).toHaveLength(1)
    state = run(state, { type: 'NEXT_ROUND', deal: deal(state, rng) })
    expect(state.round!.deal.wordId).not.toBe(oldRound.wordId)
    expect(state.round!.deal.roundId).not.toBe(oldRound.roundId)
    // Ereignisse der alten Runde bleiben wirkungslos.
    expect(reducer(state, { type: 'VOID_ROUND', roundId: oldRound.roundId })).toBe(state)
  })

  it('endet ohne gewertete Runde in der Lobby, sonst mit Endstand', () => {
    let state = started()
    state = run(state, { type: 'VOID_ROUND', roundId: roundId(state) }, { type: 'END_GAME', reason: 'ended' })
    expect(state.phase.name).toBe('LOBBY')
    expect(state.players).toHaveLength(5)

    let played = playRound(started())
    played = run(played, { type: 'END_GAME', reason: 'group' })
    expect(played.phase).toEqual({ name: 'FINAL', reason: 'group' })
    played = run(played, { type: 'TO_LOBBY' })
    expect(played.phase.name).toBe('LOBBY')
    expect(played.results).toEqual([])
    expect(played.usedWordIds).toHaveLength(1)
    expect(run(played, { type: 'FORGET_WORDS' }).usedWordIds).toEqual([])
  })

  it('verwendet den Regelschnappschuss der Runde', () => {
    const state = started()
    expect(state.round!.deal.settings).toEqual(state.settings)
    expect(state.round!.deal.settings).not.toBe(state.settings)
    expect(reducer(state, { type: 'UPDATE_SETTINGS', patch: { hints: 'none' } })).toBe(state)
    expect(activePlayerId(createInitialState())).toBeNull()
  })
})
