import { describe, expect, it } from 'vitest'
import { allCategoryIds, getWord, wordsIn } from '../src/data/catalog.ts'
import { createInitialState } from '../src/game/reducer.ts'
import type { GameState } from '../src/game/types.ts'
import { safeStorage, type SafeStorage } from '../src/storage/browser.ts'
import { DEVICE_KEY, defaultPrefs, loadPrefs, savePrefs } from '../src/storage/device.ts'
import { loadSession, parseSession, SESSION_KEY, serializeSession } from '../src/storage/session.ts'
import published from './fixtures/spielstand-e4e8a28.json'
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

const allWords = wordsIn(allCategoryIds).map((word) => word.id)

describe('Spielstand', () => {
  it.each(['word', 'wordWithStarter', 'sentence'] as const)('behält einzelne Tipps für %s', (hints) => {
    const state = start({ hints, impostorCount: 2 })
    expect(reload(state)).toEqual(state)
    const deal = state.round!.deal
    const [a, b] = deal.impostorIds
    expect(deal.hintByImpostor[a!]).not.toBe(deal.hintByImpostor[b!])
    deal.hintByImpostor[b!] = deal.hintByImpostor[a!]!
    expect(parseSession(serializeSession(state), 0).status).toBe('invalid')
  })

  describe('aus der Fassung vor den persönlichen Tipps', () => {
    /** So lag „Ellbogen“ damals im Speicher: „Platz“ für beide, ohne Verlauf und ohne Wortstand. */
    const early = (hints: 'word' | 'wordWithStarter' | 'sentence', patch = {}): GameState => {
      const state = start({ hints, impostorCount: 2, ...patch })
      const [first, second] = ['C', 'E'] as const
      const starter = 'In der Menge setzt man ihn manchmal ein.'
      const tips = {
        word: { [first]: 'Platz', [second]: 'Platz' },
        wordWithStarter: { [first]: starter, [second]: 'Platz' },
        sentence: { [first]: starter, [second]: starter },
      }[hints]
      const hintIndex = hints === 'sentence' ? null : 1
      return {
        ...state,
        recentHintsByWord: undefined,
        usedWordIds: ['koerper-12'],
        lastWordId: 'koerper-12',
        hintIndexByWord: hintIndex === null ? {} : { 'koerper-12': hintIndex },
        round: {
          ...state.round!,
          deal: {
            ...state.round!.deal,
            wordVersion: undefined,
            wordId: 'koerper-12',
            impostorIds: [first, second],
            firstSpeakerId: first,
            hintByImpostor: tips,
            hintIndex,
          },
        },
      }
    }

    it.each(['word', 'wordWithStarter', 'sentence'] as const)(
      'läuft eine Runde mit %s unverändert bis zur Wertung weiter',
      (hints) => {
        let state = early(hints)
        const { deal: original } = state.round!
        expect(getWord('koerper-12').hints).not.toContain('Platz')
        const check = () => {
          state = reload(reload(state))
          expect(state.round!.deal).toEqual(original)
        }
        for (const player of family) {
          const event = { roundId: roundId(state), playerId: player.id }
          // Neu laden bei offener Karte: dieselbe Person bekommt danach dieselbe Karte.
          state = run(state, { type: 'CARD_OPEN', ...event })
          check()
          state = run(
            state,
            { type: 'CARD_OPEN', ...event },
            { type: 'CARD_CLOSE', ...event },
            { type: 'PASS', ...event },
          )
          check()
        }
        state = talkToVote(state)
        check()
        state = voteAll(state)
        const id = roundId(state)
        for (const to of [1, 2, 3] as const) {
          state = run(state, { type: 'REVEAL_NEXT', roundId: id, to })
          check()
        }
        state = run(state, { type: 'CONFIRM_SCORE', roundId: id })
        check()
        state = run(state, { type: 'LEAVE_RESULT', roundId: id })
        expect(reload(state)).toEqual(state)

        // Ab der nächsten Runde gelten die neuen Regeln.
        const next = deal(state, seededRng(3))
        state = run(state, { type: 'NEXT_ROUND', deal: next })
        expect(new Set(Object.values(next.hintByImpostor)).size).toBe(2)
        expect(reload(state)).toEqual(state)
      },
    )

    it('läuft auch bei „Einfach zocken“ bis zur Auflösung weiter', () => {
      let state = early('word', { talk: { kind: 'cards' }, roundLimit: null, scoring: false })
      const { deal: original } = state.round!
      state = dealAllCards(reload(state))
      expect(state.phase.name).toBe('PLAY')
      expect(reload(state)).toEqual(state)
      for (const to of [1, 2] as const) {
        state = run(state, { type: 'SHOW_SOLUTION', roundId: roundId(state), to })
        expect(reload(state)).toEqual(state)
      }
      expect(state.round!.deal).toEqual(original)
      // Neu gemischt kommt dasselbe Wort wieder, jetzt mit zwei verschiedenen Tipps.
      const again = {
        ...run(state, { type: 'RESHUFFLE_WORDS' }),
        usedWordIds: allWords.filter((id) => id !== 'koerper-12'),
      }
      const next = deal(again, seededRng(5))
      expect(next.wordId).toBe('koerper-12')
      expect(new Set(Object.values(next.hintByImpostor)).size).toBe(2)
    })

    it('übernimmt einen echten Spielstand der Fassung e4e8a28 mitten in der Übergabe', () => {
      const outcome = parseSession(JSON.stringify(published), 0)
      if (outcome.status !== 'restored') throw new Error('Spielstand verloren')
      const { state } = outcome
      expect(state.phase).toEqual({ name: 'DEAL_GATE', index: 2, seen: false })
      expect(state.round!.deal).toEqual(published.round.deal)
      expect(state.round!.deal.hintByImpostor).toEqual({ C: 'Platz', D: 'Platz' })
      expect(reload(dealAllCards(state)).round!.deal).toEqual(published.round.deal)
    })

    it('verrät auch alten Karten nicht die Lösung', () => {
      const state = early('word')
      state.round!.deal.hintByImpostor.E = 'Ellbogen'
      expect(parseSession(serializeSession(state), 0)).toEqual({ status: 'invalid' })
    })
  })

  it('überlebt ein Neuladen nach jeder Übergabe und jedem Stimmzettel', () => {
    let state = start()
    const original = state.round!.deal
    for (const [index, player] of family.entries()) {
      const event = { roundId: roundId(state), playerId: player.id }
      const open = run(state, { type: 'CARD_OPEN', ...event })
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
    ['offene private Phase', (s) => ({ ...s, phase: { name: 'DEAL_PRIVATE', index: 0, seen: true } })],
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
