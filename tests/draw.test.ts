import { describe, expect, it } from 'vitest'
import { getWord, wordsIn } from '../src/data/catalog.ts'
import {
  balancedWeights,
  drawBalanced,
  drawRound,
  drawUniform,
  isConsistentDeal,
  planHints,
} from '../src/game/draw.ts'
import { createInitialState, reducer } from '../src/game/reducer.ts'
import { maxImpostors } from '../src/game/setup.ts'
import type { HintMode, RoundResult } from '../src/game/types.ts'
import { deal, fixedRng, lobby, people, playRound, run, seededRng } from '../src/test/helpers.ts'

describe('Rollen', () => {
  it('zieht in 1.500 Zuteilungen immer genau k verschiedene Impostoren', () => {
    const rng = seededRng(7)
    const startsAsImpostor = { yes: 0, no: 0 }
    for (let i = 0; i < 1500; i += 1) {
      const n = [3, 5, 8, 20, 50][i % 5]!
      const players = people(n)
      const impostorCount = 1 + (i % maxImpostors(n))
      const state = lobby(players, { impostorCount, draw: i % 2 ? 'balanced' : 'random' })
      const outcome = drawRound(state, `r${i}`, rng)
      if (!outcome.ok) throw new Error('unerwartet erschöpft')
      const ids = players.map((player) => player.id)
      expect(new Set(outcome.deal.impostorIds).size).toBe(impostorCount)
      expect(outcome.deal.impostorIds.every((id) => ids.includes(id))).toBe(true)
      expect(isConsistentDeal(outcome.deal, ids)).toBe(true)
      const starts = outcome.deal.impostorIds.includes(outcome.deal.firstSpeakerId)
      startsAsImpostor[starts ? 'yes' : 'no'] += 1
    }
    // Beide Rollen dürfen beginnen. Der Startwert ist fest, das Ergebnis also reproduzierbar.
    expect(startsAsImpostor.yes).toBeGreaterThan(0)
    expect(startsAsImpostor.no).toBeGreaterThan(0)
  })

  it('erreicht mit der einfachen Stichprobe jede Person', () => {
    const rng = seededRng(3)
    const seen = new Set<string>()
    for (let i = 0; i < 200; i += 1) drawUniform(['a', 'b', 'c', 'd'], 1, rng).forEach((id) => seen.add(id))
    expect(seen.size).toBe(4)
  })

  it('gewichtet 0, 1, 2 Einsätze mit 1, ½, ⅓', () => {
    expect(balancedWeights([0, 1, 2])).toEqual([1, 1 / 2, 1 / 3])
    expect(balancedWeights([4, 5, 6])).toEqual([1, 1 / 2, 1 / 3])
  })

  it('zieht proportional zur Gewichtssumme und entfernt gezogene Personen', () => {
    const counts: Record<string, number> = { a: 0, b: 1, c: 2 }
    const countOf = (id: string) => counts[id]!
    // Gewichtssumme 11/6: a bis 6/11, b bis 9/11, c danach.
    expect(drawBalanced(['a', 'b', 'c'], countOf, 1, fixedRng(0.54))).toEqual(['a'])
    expect(drawBalanced(['a', 'b', 'c'], countOf, 1, fixedRng(0.55))).toEqual(['b'])
    expect(drawBalanced(['a', 'b', 'c'], countOf, 1, fixedRng(0.82))).toEqual(['c'])
    // Nach a bleiben b (½) und c (⅓) mit der Grenze 0,6.
    expect(drawBalanced(['a', 'b', 'c'], countOf, 2, fixedRng(0, 0.59))).toEqual(['a', 'b'])
    expect(drawBalanced(['a', 'b', 'c'], countOf, 2, fixedRng(0, 0.61))).toEqual(['a', 'c'])
    expect(drawBalanced(['a', 'b', 'c'], countOf, 3, fixedRng(0.999999, 0.999999, 0)).sort()).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('schließt die vorige gewertete Startperson aus', () => {
    const rng = seededRng(11)
    let state = lobby(people(3), { roundLimit: null })
    state = run(state, { type: 'START', deal: deal(state, rng) })
    for (let i = 0; i < 40; i += 1) {
      state = playRound(state)
      const previous = state.results.at(-1)!.firstSpeakerId
      const next = deal(state, rng)
      expect(next.firstSpeakerId).not.toBe(previous)
      state = run(state, { type: 'NEXT_ROUND', deal: next })
    }
  })
})

describe('Wortvorrat', () => {
  it('spielt eine ganze Kategorie ohne Wiederholung und meldet dann Erschöpfung', () => {
    const size = wordsIn(['film']).length
    const rng = seededRng(5)
    let state = lobby(people(3), { roundLimit: null, categoryIds: ['film'] })
    state = run(state, { type: 'START', deal: deal(state, rng) })
    for (let i = 1; i < size; i += 1) {
      state = playRound(state)
      state = run(state, { type: 'NEXT_ROUND', deal: deal(state, rng) })
    }
    state = playRound(state)
    expect(new Set(state.usedWordIds).size).toBe(size)
    expect(drawRound(state, 'x', rng)).toEqual({ ok: false, reason: 'exhausted' })

    // Andere Kategorie: es geht ohne Zurücksetzen weiter, danach bleibt „film“ gesperrt.
    const wider = run(state, { type: 'UPDATE_SETTINGS', patch: { categoryIds: ['film', 'sport'] } })
    for (let i = 0; i < 50; i += 1) expect(deal(wider, rng).wordId).toMatch(/^sport-/)
    const back = run(wider, { type: 'UPDATE_SETTINGS', patch: { categoryIds: ['film'] } })
    expect(drawRound(back, 'x', rng).ok).toBe(false)

    // Neu mischen gibt nur die gewählte Auswahl frei und wiederholt nicht sofort.
    const withOther = { ...state, usedWordIds: [...state.usedWordIds, 'sport-01'] }
    const fresh = run(withOther, { type: 'RESHUFFLE_WORDS' })
    expect(fresh.usedWordIds).toEqual(['sport-01'])
    for (let i = 0; i < 100; i += 1) expect(deal(fresh, rng).wordId).not.toBe(state.lastWordId)
  })

  it('kommt mit einem Vorrat aus einem einzigen Wort zurecht', () => {
    const all = wordsIn(['film']).map((word) => word.id)
    const state = {
      ...lobby(people(3), { categoryIds: ['film'] }),
      usedWordIds: all.filter((id) => id !== 'film-01'),
      lastWordId: 'film-01',
      exampleSeen: true,
    }
    expect(deal(state, seededRng(1)).wordId).toBe('film-01')
  })

  it('beginnt nach der Beispielrunde nicht mit Popcorn', () => {
    let state = lobby(people(3), { categoryIds: ['film'], roundLimit: null })
    // Der kleinste Zufallswert trifft sonst das erste Wort der Kategorie.
    const lowest = () => 0
    expect(deal(state, lowest).wordId).toBe('film-01')
    state = run(state, { type: 'EXAMPLE_SEEN' })
    const first = deal(state, lowest)
    expect(first.wordId).toBe('film-02')
    // Nur die erste Ziehung ist betroffen.
    state = run(state, { type: 'START', deal: first })
    state = playRound(state)
    expect(deal(state, lowest).wordId).toBe('film-01')
  })
})

describe('Tipps', () => {
  const word = getWord('film-01')
  const settings = (hints: HintMode) => ({ ...createInitialState().settings, hints })

  it.each<[HintMode, string | null, string | null]>([
    ['none', null, null],
    ['starterOnly', word.starter, null],
    ['word', word.hints[0], word.hints[0]],
    ['wordWithStarter', word.starter, word.hints[0]],
    ['sentence', word.starter, word.starter],
  ])('%s', (mode, whenStarting, otherwise) => {
    const plan = planHints(settings(mode), word, ['C', 'D'], 'C', undefined, () => 0)
    expect(plan.hintByImpostor).toEqual({ C: whenStarting, D: otherwise })
    const crewStarts = planHints(settings(mode), word, ['C', 'D'], 'A', undefined, () => 0)
    expect(crewStarts.hintByImpostor).toEqual({ C: otherwise, D: otherwise })
  })

  it('nimmt bei erneuter Ziehung ein anderes Tippwort', () => {
    const plan = (last: number | undefined, rng: () => number) =>
      planHints(settings('word'), word, ['C'], 'A', last, rng).hintIndex
    expect(plan(undefined, () => 0)).toBe(0)
    const last = word.hints.length - 1
    expect(plan(undefined, () => 0.99)).toBe(last)
    expect(plan(0, () => 0)).toBe(1)
    expect(plan(last, () => 0.99)).toBe(last - 1)
  })

  it('merkt den Tippindex nur, wenn ein Tippwort gezogen wurde', () => {
    const state = lobby(people(3), { hints: 'word' })
    const first = deal(state, seededRng(2))
    expect(run(state, { type: 'START', deal: first }).hintIndexByWord).toEqual({
      [first.wordId]: first.hintIndex,
    })
    const silent = lobby(people(3), { hints: 'none' })
    const started = run(silent, { type: 'START', deal: deal(silent, seededRng(2)) })
    expect(started.hintIndexByWord).toEqual({})
    expect(Object.values(started.round!.deal.hintByImpostor)).toEqual([null])
  })
})

describe('Ausgleich', () => {
  it('zählt nur gewertete Runden, ein Abbruch ändert nichts', () => {
    const rng = seededRng(9)
    let state = lobby(people(4), { roundLimit: null })
    state = run(state, { type: 'START', deal: deal(state, rng) })
    const id = state.round!.deal.roundId
    const usedBefore = state.usedWordIds
    state = reducer(state, { type: 'VOID_ROUND', roundId: id })
    expect(state.results).toEqual<RoundResult[]>([])
    expect(state.usedWordIds).toEqual(usedBefore)
    expect(deal(state, rng).wordId).not.toBe(usedBefore[0])
  })
})
