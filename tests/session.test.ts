import { describe, expect, it } from 'vitest'
import { createInitialState } from '../src/game/reducer.ts'
import type { GameState } from '../src/game/types.ts'
import { safeStorage, type SafeStorage } from '../src/storage/browser.ts'
import { DEVICE_KEY, defaultPrefs, loadPrefs, savePrefs } from '../src/storage/device.ts'
import { loadSession, parseSession, SESSION_KEY, serializeSession } from '../src/storage/session.ts'
import {
  deal,
  dealAllCards,
  family,
  lobby,
  playRound,
  roundId,
  run,
  seededRng,
  simpleBallot,
  submit,
  talkToVote,
  voteAll,
} from '../src/test/helpers.ts'

const reload = (state: GameState, now = 0): GameState => {
  const outcome = parseSession(serializeSession(state), now)
  if (outcome.status !== 'restored') throw new Error(`Nicht wiederhergestellt: ${outcome.status}`)
  return outcome.state
}

const start = (patch = {}) => {
  const state = lobby(family, patch)
  return run(state, { type: 'START', deal: deal(state, seededRng(8)) })
}

describe('Spielstand', () => {
  it('überlebt ein Neuladen nach jeder Übergabe und jedem Stimmzettel', () => {
    let state = start()
    const original = state.round!.deal
    for (const [index, player] of family.entries()) {
      const event = { roundId: roundId(state), playerId: player.id }
      const open = run(state, { type: 'OPEN_GATE', ...event }, { type: 'CARD_OPEN', ...event })
      const restored = reload(open)
      expect(restored.phase).toEqual({ name: 'DEAL_GATE', index, seen: false })
      expect(restored.round!.deal).toEqual(original)
      state = run(open, { type: 'CARD_CLOSE', ...event }, { type: 'PASS', ...event })
      expect(reload(state)).toEqual(state)
    }
    state = reload(talkToVote(state))
    for (const [index, player] of family.entries()) {
      const open = run(state, { type: 'OPEN_GATE', roundId: roundId(state), playerId: player.id })
      expect(reload(open).phase).toEqual({ name: 'VOTE_GATE', index })
      state = reload(submit(state, simpleBallot(state, player.id, 'Zugabe')))
      expect(state.round!.ballots).toHaveLength(index + 1)
    }
    expect(state.phase.name).toBe('REVEAL_READY')
  })

  it('stellt Auflösung, Ergebnis, Zwischenstand und Finale wieder her', () => {
    let state = voteAll(talkToVote(dealAllCards(start({ roundLimit: 1 }))))
    const id = roundId(state)
    for (const to of [1, 2, 3] as const) {
      state = run(state, { type: 'REVEAL_NEXT', roundId: id, to })
      expect(reload(state)).toEqual(state)
    }
    state = run(state, { type: 'CONFIRM_SCORE', roundId: id })
    expect(reload(state)).toEqual(state)
    state = run(state, { type: 'LEAVE_RESULT', roundId: id })
    expect(reload(state)).toEqual(state)
    expect(state.phase.name).toBe('FINAL')

    let between = playRound(start())
    between = run(between, { type: 'LEAVE_RESULT', roundId: roundId(between) })
    expect(reload(between)).toEqual(between)
  })

  it('berechnet eine laufende Uhr nach dem Laden neu', () => {
    let state = dealAllCards(start({ talk: { kind: 'timer', seconds: 60 } }))
    const id = roundId(state)
    state = run(state, { type: 'BEGIN', roundId: id }, { type: 'TIMER_START', roundId: id, now: 1000 })
    expect(reload(state, 30_000).round!.talk).toEqual({
      kind: 'timer',
      clock: { status: 'running', deadlineMs: 61_000 },
    })
    expect(reload(state, 61_000).round!.talk).toEqual({ kind: 'timer', clock: { status: 'expired' } })
  })

  it.each<[string, (state: GameState) => unknown]>([
    ['unbekannte Version', (s) => ({ ...s, schemaVersion: 2 })],
    ['fehlende Wort-ID', (s) => ({ ...s, round: { ...s.round!, deal: { ...s.round!.deal, wordId: 'weg-01' } } })],
    ['fremde Rolle', (s) => ({ ...s, round: { ...s.round!, deal: { ...s.round!.deal, impostorIds: ['Z'] } } })],
    ['offene private Phase', (s) => ({ ...s, phase: { name: 'DEAL_PRIVATE', index: 0, seen: true, open: true } })],
    ['Phase ohne Stimmzettel', (s) => ({ ...s, phase: { name: 'REVEAL_READY' } })],
    ['Phase ohne Runde', (s) => ({ ...s, round: null })],
    ['unbekannte Kategorie', (s) => ({ ...s, settings: { ...s.settings, categoryIds: ['weg'] } })],
    ['leeres Objekt', () => ({})],
  ])('lehnt ab: %s', (_, damage) => {
    expect(parseSession(JSON.stringify(damage(start())), 0)).toEqual({ status: 'invalid' })
  })

  it('kommt mit kaputtem JSON und gesperrtem Speicher zurecht', () => {
    expect(parseSession('{kaputt', 0)).toEqual({ status: 'invalid' })
    const blocked: SafeStorage = { read: () => null, write: () => false, remove: () => {} }
    expect(loadSession(blocked, 0)).toEqual({ status: 'none' })
    const storage = safeStorage('sessionStorage')
    expect(storage.write(SESSION_KEY, serializeSession(createInitialState()))).toBe(true)
    expect(loadSession(storage, 0).status).toBe('restored')
  })

  it('speichert nie den Wortbestand', () => {
    expect(serializeSession(start()).length).toBeLessThan(4000)
  })
})

describe('Geräteeinstellungen', () => {
  it('speichert Namen nur auf Wunsch und räumt nur den eigenen Schlüssel auf', () => {
    const storage = safeStorage('localStorage')
    localStorage.setItem('fremd', 'bleibt')
    savePrefs(storage, { rememberNames: false, sound: true, names: ['Anna'] })
    expect(localStorage.getItem(DEVICE_KEY)).not.toContain('Anna')
    savePrefs(storage, { rememberNames: true, sound: false, names: ['Anna', 'anna', 'Ben'] })
    expect(loadPrefs(storage)).toEqual({ rememberNames: true, sound: false, names: ['Anna', 'Ben'] })
    savePrefs(storage, defaultPrefs)
    expect(localStorage.getItem(DEVICE_KEY)).toBeNull()
    expect(localStorage.getItem('fremd')).toBe('bleibt')
    localStorage.setItem(DEVICE_KEY, '{"kaputt"')
    expect(loadPrefs(storage)).toEqual(defaultPrefs)
  })
})
