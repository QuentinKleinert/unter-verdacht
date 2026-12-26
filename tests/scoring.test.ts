import { describe, expect, it } from 'vitest'
import { getWord } from '../src/data/catalog.ts'
import { evaluateRound, explainWinner, standings, tallyVotes } from '../src/game/scoring.ts'
import type { Ballot, RoundResult } from '../src/game/types.ts'
import { family } from '../src/test/helpers.ts'
import fixtures from './fixtures/Impostor-Prueffaelle.json'

type Fixture = {
  id: string
  playerIds: string[]
  impostorIds: string[]
  wordId: string
  ballots: Ballot[]
  reviewOverrides: Record<string, boolean>
  expected: {
    votes: Record<string, number>
    accusedIds: string[]
    caughtIds: string[]
    acceptedIds: string[]
    winner: 'crew' | 'impostors'
    delta: Record<string, number>
  }
}

const evaluate = (test: Fixture, scoring = true) =>
  evaluateRound({
    playerIds: test.playerIds,
    impostorIds: test.impostorIds,
    word: getWord(test.wordId),
    ballots: test.ballots,
    overrides: test.reviewOverrides,
    scoring,
  })

describe('Mitgelieferte Prüffälle gegen die App-Funktionen', () => {
  const cases = fixtures.cases as unknown as Fixture[]

  it('enthält alle 14 Fälle', () => {
    expect(fixtures.schemaVersion).toBe(1)
    expect(cases).toHaveLength(14)
  })

  it.each(cases.map((test) => [test.id, test] as const))('%s', (_, test) => {
    const actual = evaluate(test)
    expect(actual.votes).toEqual(test.expected.votes)
    expect(new Set(actual.accusedIds)).toEqual(new Set(test.expected.accusedIds))
    expect(new Set(actual.caughtIds)).toEqual(new Set(test.expected.caughtIds))
    expect(new Set(actual.acceptedIds)).toEqual(new Set(test.expected.acceptedIds))
    expect(actual.winner).toBe(test.expected.winner)
    expect(actual.delta).toEqual(test.expected.delta)
  })

  it('behält ohne Punktewertung den Teamentscheid', () => {
    for (const test of cases) {
      const actual = evaluate(test, false)
      expect(actual.winner).toBe(test.expected.winner)
      expect(Object.values(actual.delta).every((points) => points === 0)).toBe(true)
    }
  })
})

describe('Eindeutig gewählt', () => {
  // Stimmzettel, die genau die Stände aus Abschnitt 7 erzeugen.
  const tally = (votes: number[], k: number) => {
    const ids = votes.map((_, i) => `p${i}`)
    const ballots: Ballot[] = votes.flatMap((count, i) =>
      Array.from({ length: count }, () => ({ voterId: 'x', suspects: [`p${i}`], text: null })),
    )
    return tallyVotes(ids, ballots, k)
  }

  it.each([
    [1, [3, 2, 0, 0, 0], ['p0'], []],
    [1, [2, 2, 0, 0], [], ['p0', 'p1']],
    [2, [4, 4, 2, 1, 1, 0], ['p0', 'p1'], []],
    [2, [5, 2, 2, 2, 1, 0], ['p0'], ['p1', 'p2', 'p3']],
  ] as const)('%i Impostoren, Stimmen %j', (k, votes, accused, tied) => {
    const result = tally([...votes], k)
    expect(result.accusedIds).toEqual(accused)
    expect(result.tiedIds).toEqual(tied)
  })
})

describe('Begründung', () => {
  it('nennt Rettung durch das Wort und durch Gleichstand', () => {
    expect(
      explainWinner(family, ['C'], {
        winner: 'impostors',
        caughtIds: ['C'],
        acceptedIds: ['C'],
        tiedIds: [],
      }),
    ).toEqual(['Cem hat das Wort trotz Enttarnung erraten.'])
    expect(
      explainWinner(family, ['C', 'D'], {
        winner: 'impostors',
        caughtIds: ['C'],
        acceptedIds: ['C'],
        tiedIds: ['D', 'E'],
      }),
    ).toEqual([
      'Der Gleichstand hat Dana gerettet.',
      'Cem hat das Wort trotz Enttarnung erraten.',
    ])
  })
})

describe('Rangliste', () => {
  it('teilt Ränge als 1, 1, 3 und behält die Sitzreihenfolge', () => {
    const result = {
      delta: { A: 2, B: 5, C: 5, D: 0, E: 2 },
      hits: {},
      impostorIds: [],
      caughtIds: [],
      acceptedIds: [],
    } as unknown as RoundResult
    const table = standings(family, [result])
    expect(table.map((row) => [row.player.id, row.rank, row.total])).toEqual([
      ['B', 1, 5],
      ['C', 1, 5],
      ['A', 3, 2],
      ['E', 3, 2],
      ['D', 5, 0],
    ])
  })
})
