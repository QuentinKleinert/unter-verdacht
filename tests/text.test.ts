import { describe, expect, it } from 'vitest'
import bank from '../src/data/Impostor-Wortschatz.json'
import {
  allCategoryIds,
  categories,
  countWords,
  familyCategoryIds,
  getWord,
} from '../src/data/catalog.ts'
import { MIN_HINTS, validateBank } from '../src/data/validate.ts'
import { isAccepted, isValidAnswerText, matchesWord, normalizeAnswer } from '../src/game/answers.ts'
import { checkName, cleanName, initials, movePlayer, parseNames } from '../src/game/names.ts'
import type { Word } from '../src/game/types.ts'
import { people } from '../src/test/helpers.ts'

describe('Wortprüfung', () => {
  const word = (solution: string, aliases: string[] = []): Word => ({
    id: 'x-1',
    word: solution,
    aliases,
    hints: ['a', 'b'],
    starter: 'Satz.',
  })

  it.each([
    [' POP-corn! ', 'Popcorn', true],
    ['popcorn', 'Popcorn', true],
    ['Pop', 'Popcorn', false],
    ['Popkorn', 'Popcorn', false],
    ['Doener', 'Döner', true],
    ['DÖNER', 'Döner', true],
    ['Do\u0308ner', 'Döner', true],
    ['Fussball', 'Fußball', true],
    ['schwarzes  loch', 'Schwarzes Loch', true],
    ['Schwarzes-Loch', 'Schwarzes Loch', true],
    ['Loch', 'Schwarzes Loch', false],
    ['Popcorns', 'Popcorn', false],
    ['...', 'Popcorn', false],
    ['', 'Popcorn', false],
  ])('„%s“ gegen „%s“ ergibt %s', (guess, solution, expected) => {
    expect(matchesWord(guess, word(solution))).toBe(expected)
  })

  it('akzeptiert hinterlegte Alternativen', () => {
    expect(matchesWord('Couch', getWord('wohnen-01'))).toBe(true)
  })

  it('lässt die Gruppe in beide Richtungen überstimmen, einen Pass aber nie', () => {
    const popcorn = getWord('film-01')
    const ballot = (text: string | null) => ({ voterId: 'C', suspects: ['A'], text })
    expect(isAccepted(ballot('Popkorn'), popcorn, undefined)).toBe(false)
    expect(isAccepted(ballot('Popkorn'), popcorn, true)).toBe(true)
    expect(isAccepted(ballot('Popcorn'), popcorn, false)).toBe(false)
    expect(isAccepted(ballot(null), popcorn, true)).toBe(false)
  })

  it('begrenzt Antworten auf 1 bis 60 sichtbare Zeichen', () => {
    expect(isValidAnswerText('   ')).toBe(false)
    expect(isValidAnswerText('ä'.repeat(60))).toBe(true)
    expect(isValidAnswerText('a\u0308'.repeat(60))).toBe(true)
    expect(isValidAnswerText('a'.repeat(61))).toBe(false)
  })
})

describe('Wortschatz', () => {
  it('ist gültig und vollständig ausgeliefert', () => {
    const { problems, counts } = validateBank(bank)
    expect(problems).toEqual([])
    expect(counts.categories).toBe(44)
    expect(counts.words).toBeGreaterThanOrEqual(1328)
    expect(counts.starters).toBe(counts.words)
    expect(counts.hints).toBeGreaterThanOrEqual(counts.words * MIN_HINTS)
    expect(categories.every((category) => category.words.length >= 20)).toBe(true)
    expect(countWords(familyCategoryIds)).toBeGreaterThanOrEqual(1024)
    expect(familyCategoryIds).toHaveLength(34)
    expect(countWords(allCategoryIds)).toBe(counts.words)
  })

  it('hat für jedes Wort mindestens 20 verschiedene Tipps', () => {
    for (const word of categories.flatMap((category) => category.words)) {
      const distinct = new Set(word.hints.map(normalizeAnswer)).size
      expect(distinct, word.id).toBe(word.hints.length)
      expect(distinct, word.id).toBeGreaterThanOrEqual(MIN_HINTS)
      expect(distinct, word.id).toBeLessThanOrEqual(30)
    }
    expect(getWord('koerper-12').hints.map(normalizeAnswer)).not.toContain('platz')
    expect(getWord('musik-21').hints.map(normalizeAnswer)).not.toContain('nacht')
  })

  it('meldet Fehler mit Kategorie und ID', () => {
    const broken = structuredClone(bank) as unknown as {
      categories: { words: { word: string; hints: string[]; starter: string; id: string }[] }[]
    }
    const [first, second, third, fourth] = broken.categories[0]!.words
    first!.hints = ['Couchtisch', 'Couchtisch']
    second!.word = 'SOFA'
    third!.starter = 'Kein Satzende'
    fourth!.id = first!.id
    const { problems } = validateBank(broken)
    expect(problems).toContain('wohnen / wohnen-01: Tippwörter sind gleich')
    expect(problems).toContain(
      'wohnen / wohnen-01: braucht mindestens 20 verschiedene Tippwörter, hat 1',
    )
    expect(problems).toContain('wohnen / wohnen-01: Tipp „Couchtisch“ enthält die Lösung')
    expect(problems).toContain('wohnen / wohnen-02: Lösung „SOFA“ gibt es schon bei wohnen-01')
    expect(problems).toContain('wohnen / wohnen-03: Starthilfe ist kein vollständiger Satz')
    expect(problems).toContain('wohnen / wohnen-01: Wort-ID ist doppelt')
  })

  it('erlaubt zusätzliche Kategorien', () => {
    const extended = structuredClone(bank) as unknown as { categories: unknown[] }
    extended.categories.push({
      id: 'familie',
      label: 'Unsere Familie',
      defaultOn: false,
      words: [
        {
          id: 'familie-01',
          word: 'Omas Keksdose',
          aliases: [],
          // Eine eigene Kategorie muss dieselbe Mindestmenge mitbringen.
          hints: (
            'Blech Versteck Nähzeug Deckel Muster Küche Schrank Weihnachten Krümel Knöpfe ' +
            'Garn Nadel Überraschung Dänemark Butter Klappern Rund Regal Erinnerung Naschen'
          ).split(' '),
          starter: 'Manchmal ist nur Nähzeug drin.',
        },
      ],
    })
    expect(validateBank(extended).problems).toEqual([])
  })

  it.each([[null], [[]], [{}], [{ schemaVersion: 1, locale: 'de-DE', categories: [] }]])(
    'lehnt %j ohne Absturz ab',
    (value) => {
      expect(validateBank(value).problems.length).toBeGreaterThan(0)
    },
  )

  it('normalisiert Ersatzschreibweisen', () => {
    expect(normalizeAnswer('Größe – Übung!')).toBe('groesseuebung')
  })
})

describe('Namen', () => {
  it('vereinheitlicht Leerraum und Unicode', () => {
    expect(cleanName('  Anna \t  Lena ')).toBe('Anna Lena')
    expect(cleanName('Jo\u0308rg')).toBe('Jörg')
  })

  it('erkennt Duplikate unabhängig von Schreibweise', () => {
    expect(checkName(' Anna ', ['anna'])).toBe('duplicate')
    expect(checkName('An\u200bna', ['Anna'])).toBe('duplicate')
    expect(checkName('Anna K.', ['Anna'])).toBeNull()
  })

  it('erlaubt Akzente, Bindestriche und 1 bis 30 Zeichen', () => {
    for (const name of ['Ö', 'Zoë-Marie', 'Renée', 'O’Neil', '👩‍👩‍👧', 'x'.repeat(30)]) {
      expect(checkName(name, [])).toBeNull()
    }
    expect(checkName('x'.repeat(31), [])).toBe('tooLong')
    expect(checkName(' \u200b ', [])).toBe('empty')
  })

  it('liest Zeilen und Kommas, ignoriert Leerzeilen und markiert Duplikate', () => {
    expect(parseNames('Anna, Ben\n\n cem \nanna,,', ['Dana'])).toEqual([
      { name: 'Anna', problem: null },
      { name: 'Ben', problem: null },
      { name: 'cem', problem: null },
      { name: 'anna', problem: 'duplicate' },
    ])
    expect(parseNames('Dana', ['Dana'])).toEqual([{ name: 'Dana', problem: 'duplicate' }])
  })

  it('bildet Initialen', () => {
    expect(['Anna', 'Anna K.', 'Zoë-Marie', 'ömer'].map(initials)).toEqual(['A', 'AK', 'ZM', 'Ö'])
  })

  it('verschiebt Sitze ohne jemanden zu verlieren', () => {
    const order = (list: { id: string }[]) => list.map((player) => player.id).join()
    const list = people(4)
    expect(order(movePlayer(list, 0, 2))).toBe('p2,p3,p1,p4')
    expect(order(movePlayer(list, 3, 0))).toBe('p4,p1,p2,p3')
    expect(movePlayer(list, 0, -1)).toBe(list)
    expect(movePlayer(list, 3, 4)).toBe(list)
  })
})
