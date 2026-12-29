import { describe, expect, it } from 'vitest'
import { impostorCounts } from '../src/game/draw.ts'
import { isGameOver, reducer } from '../src/game/reducer.ts'
import { teamScore } from '../src/game/scoring.ts'
import type { GameState } from '../src/game/types.ts'
import { parseSession, serializeSession } from '../src/storage/session.ts'
import { deal, dealAllCards, family, lobby, roundId, run, seededRng } from '../src/test/helpers.ts'

/* „Nur Karten“: Die App verteilt die Rollen, alles andere passiert am Tisch. */

const rng = seededRng(21)
const start = (patch = {}) => {
  const state = lobby(family, { talk: { kind: 'cards' }, ...patch })
  return run(state, { type: 'START', deal: deal(state, rng) })
}
const next = (state: GameState) => run(state, { type: 'NEXT_ROUND', deal: deal(state, rng) })
const solution = (state: GameState, to: 1 | 2) =>
  reducer(state, { type: 'SHOW_SOLUTION', roundId: roundId(state), to })

const reload = (state: GameState) => {
  const outcome = parseSession(serializeSession(state), 0)
  if (outcome.status !== 'restored') throw new Error(outcome.status)
  return outcome.state
}

describe('Nur Karten', () => {
  it('geht nach der letzten Karte an den Tisch und kennt keine Abstimmung', () => {
    const state = dealAllCards(start())
    expect(state.phase).toEqual({ name: 'PLAY' })
    const id = roundId(state)
    for (const type of ['BEGIN', 'OPEN_VOTE', 'STEP_BACK', 'LEAVE_RESULT', 'CONFIRM_SCORE'] as const) {
      expect(reducer(state, { type, roundId: id })).toBe(state)
    }
    expect(state.results).toHaveLength(1)
    expect(state.results[0]).toMatchObject({ roundId: id, winner: null, caughtIds: [], hits: {} })
    expect(Object.values(state.results[0]!.delta)).toEqual([0, 0, 0, 0, 0])
    expect(teamScore(state.results)).toEqual({ crew: 0, impostors: 0 })
  })

  it('löst nur auf Wunsch und nur Schritt für Schritt auf', () => {
    const table = dealAllCards(start())
    expect(solution(table, 2)).toBe(table)
    const first = solution(table, 1)
    expect(first.phase).toEqual({ name: 'SOLUTION', stage: 1 })
    expect(solution(first, 1)).toBe(first)
    const second = solution(first, 2)
    expect(second.phase).toEqual({ name: 'SOLUTION', stage: 2 })
    expect(solution(second, 2)).toBe(second)
    for (const state of [table, first, second]) {
      expect(next(state).phase).toEqual({ name: 'DEAL_GATE', index: 0, seen: false })
      expect(next(state).results).toHaveLength(1)
    }
    // Vor der letzten Karte gibt es nichts aufzulösen und nichts zu überspringen.
    const dealing = start()
    expect(solution(dealing, 1)).toBe(dealing)
    expect(next(dealing)).toBe(dealing)
  })

  it('endet nie von selbst und wechselt Wörter, Rollen und Startperson', () => {
    let state = dealAllCards(start({ roundLimit: 1 }))
    for (let i = 0; i < 40; i += 1) {
      expect(isGameOver(state)).toBe(false)
      const previous = state.round!.deal
      state = next(state)
      expect(state.round!.deal.firstSpeakerId).not.toBe(previous.firstSpeakerId)
      state = dealAllCards(state)
    }
    expect(state.results).toHaveLength(41)
    expect(new Set(state.usedWordIds).size).toBe(41)
    const counts = family.map(({ id }) => impostorCounts(state.results).get(id) ?? 0)
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(4)
  })

  it('zählt eine ersetzte Runde nicht mit', () => {
    const dealing = start()
    const voided = run(dealing, { type: 'VOID_ROUND', roundId: roundId(dealing) })
    expect(voided).toMatchObject({ phase: { name: 'ROUND_VOIDED' }, results: [], round: null })
    const table = dealAllCards(start())
    expect(run(table, { type: 'VOID_ROUND', roundId: roundId(table) }).results).toEqual([])
  })

  it('kehrt ohne Endstand in die Lobby zurück und behält Gruppe, Regeln und gespielte Wörter', () => {
    const table = dealAllCards(next(dealAllCards(start())))
    const back = run(table, { type: 'END_GAME', reason: 'ended' })
    expect(back.phase).toEqual({ name: 'LOBBY' })
    expect(back).toMatchObject({ results: [], round: null, players: family, settings: table.settings })
    expect(back.usedWordIds).toHaveLength(2)
  })

  it('mischt sich mitten in einer Partie nicht mit Spielarten, die werten', () => {
    const table = dealAllCards(start())
    const same = run(table, { type: 'UPDATE_SETTINGS', patch: { talk: { kind: 'free' }, hints: 'none' } })
    expect(same.settings).toMatchObject({ talk: { kind: 'cards' }, hints: 'none' })
    const scored = lobby(family)
    const voided = run(
      scored,
      { type: 'START', deal: deal(scored, rng) },
    )
    const between = run(voided, { type: 'VOID_ROUND', roundId: roundId(voided) })
    expect(
      run(between, { type: 'UPDATE_SETTINGS', patch: { talk: { kind: 'cards' } } }).settings.talk,
    ).toEqual({ kind: 'laps', count: 2 })
  })

  it('überlebt ein Neuladen in jedem Schritt', () => {
    let state = start()
    expect(reload(state)).toEqual(state)
    state = dealAllCards(state)
    expect(reload(state)).toEqual(state)
    for (const stage of [1, 2] as const) {
      state = solution(state, stage)
      expect(reload(state)).toEqual(state)
    }
    state = next(state)
    expect(reload(state)).toEqual(state)
  })

  it.each<[string, (state: GameState) => unknown]>([
    ['Abstimmung', (s) => ({ ...s, phase: { name: 'VOTE_GATE', index: 0 } })],
    ['Gespräch mit App', (s) => ({ ...s, results: [], phase: { name: 'TALK' } })],
    ['gewertetes Ergebnis', (s) => ({ ...s, results: s.results.map((r) => ({ ...r, winner: 'crew' })) })],
    ['fehlender Eintrag', (s) => ({ ...s, results: [] })],
    ['unbekannter Schritt', (s) => ({ ...s, phase: { name: 'SOLUTION', stage: 3 } })],
  ])('weist einen widersprüchlichen Stand ab: %s', (_, change) => {
    const table = dealAllCards(start())
    const raw = JSON.stringify({ ...JSON.parse(serializeSession(table)), ...(change(table) as object) })
    expect(parseSession(raw, 0).status).toBe('invalid')
  })

  it('lädt laufende Partien aus der Zeit vor „Nur Karten“ weiter', () => {
    const old = lobby(family)
    const running = run(old, { type: 'START', deal: deal(old, rng) })
    expect(reload(running)).toEqual(running)
  })
})
