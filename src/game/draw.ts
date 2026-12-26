import { EXAMPLE_WORD_ID, getWord, wordsIn } from '../data/catalog.ts'
import type { Deal, GameState, PlayerId, RoundResult, Settings, Word } from './types.ts'

/** Zufallsquelle mit Werten in [0, 1). In Tests durch feste Werte ersetzt. */
export type Rng = () => number

export function pickIndex(length: number, rng: Rng): number {
  return Math.min(length - 1, Math.floor(rng() * length))
}

/** Fisher-Yates auf einer Kopie, dann die ersten k. */
export function drawUniform(ids: readonly PlayerId[], k: number, rng: Rng): PlayerId[] {
  const pool = [...ids]
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = pickIndex(i + 1, rng)
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return pool.slice(0, k)
}

/** weight = 1 / (1 + c - m) mit m als bisher kleinster Zahl an Impostor-Einsätzen. */
export function balancedWeights(counts: readonly number[]): number[] {
  const min = Math.min(...counts)
  return counts.map((count) => 1 / (1 + count - min))
}

/** Gewichtete Ziehung ohne Zurücklegen. Niemand ist sicher ausgeschlossen. */
export function drawBalanced(
  ids: readonly PlayerId[],
  countOf: (id: PlayerId) => number,
  k: number,
  rng: Rng,
): PlayerId[] {
  const weights = balancedWeights(ids.map(countOf))
  const pool = ids.map((id, i) => ({ id, weight: weights[i]! }))
  const drawn: PlayerId[] = []
  while (drawn.length < k && pool.length > 0) {
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0)
    let ticket = rng() * total
    let index = pool.findIndex((entry) => {
      ticket -= entry.weight
      return ticket < 0
    })
    if (index === -1) index = pool.length - 1
    drawn.push(pool.splice(index, 1)[0]!.id)
  }
  return drawn
}

export function impostorCounts(results: readonly RoundResult[]): Map<PlayerId, number> {
  const counts = new Map<PlayerId, number>()
  for (const result of results) {
    for (const id of result.impostorIds) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

export function unusedWords(categoryIds: readonly string[], usedWordIds: readonly string[]): Word[] {
  const used = new Set(usedWordIds)
  return wordsIn(categoryIds).filter((word) => !used.has(word.id))
}

/** Schließt ein Wort nur aus, solange es eine Alternative gibt. */
function avoid(pool: Word[], wordId: string | null): Word[] {
  if (wordId === null) return pool
  const rest = pool.filter((word) => word.id !== wordId)
  return rest.length > 0 ? rest : pool
}

type HintPlan = Pick<Deal, 'hintByImpostor' | 'hintIndex'>

export function planHints(
  settings: Settings,
  word: Word,
  impostorIds: readonly PlayerId[],
  firstSpeakerId: PlayerId,
  lastIndex: number | undefined,
  rng: Rng,
): HintPlan {
  const kindOf = (id: PlayerId): 'none' | 'word' | 'sentence' => {
    const starts = id === firstSpeakerId
    switch (settings.hints) {
      case 'none':
        return 'none'
      case 'starterOnly':
        return starts ? 'sentence' : 'none'
      case 'word':
        return 'word'
      case 'wordWithStarter':
        return starts ? 'sentence' : 'word'
      case 'sentence':
        return 'sentence'
    }
  }

  const needsWord = impostorIds.some((id) => kindOf(id) === 'word')
  let hintIndex: number | null = null
  if (needsWord) {
    const options = word.hints.map((_, i) => i).filter((i) => i !== lastIndex)
    hintIndex = options[pickIndex(options.length, rng)]!
  }

  const hintByImpostor: Record<PlayerId, string | null> = {}
  for (const id of impostorIds) {
    const kind = kindOf(id)
    hintByImpostor[id] =
      kind === 'none' ? null : kind === 'sentence' ? word.starter : word.hints[hintIndex!]!
  }
  return { hintByImpostor, hintIndex }
}

export type DrawContext = Pick<
  GameState,
  'players' | 'settings' | 'usedWordIds' | 'lastWordId' | 'hintIndexByWord' | 'results' | 'exampleSeen'
>

export type DrawOutcome = { ok: true; deal: Deal } | { ok: false; reason: 'exhausted' }

/**
 * Zieht eine komplette Spielrunde. Wird genau einmal vor der ersten Übergabe aufgerufen,
 * nie im Reducer und nie beim Rendern. Reihenfolge der Zufallswerte: Wort, Rollen, Start, Tipp.
 */
export function drawRound(context: DrawContext, roundId: string, rng: Rng): DrawOutcome {
  const { players, settings, results } = context
  let pool = unusedWords(settings.categoryIds, context.usedWordIds)
  if (pool.length === 0) return { ok: false, reason: 'exhausted' }
  pool = avoid(pool, context.lastWordId)
  if (context.exampleSeen) pool = avoid(pool, EXAMPLE_WORD_ID)
  const word = pool[pickIndex(pool.length, rng)]!

  const ids = players.map((player) => player.id)
  const counts = impostorCounts(results)
  const impostorIds =
    settings.draw === 'balanced'
      ? drawBalanced(ids, (id) => counts.get(id) ?? 0, settings.impostorCount, rng)
      : drawUniform(ids, settings.impostorCount, rng)

  const previousStart = results.at(-1)?.firstSpeakerId
  const starters = ids.filter((id) => id !== previousStart)
  const firstSpeakerId = starters[pickIndex(starters.length, rng)]!

  const hints = planHints(
    settings,
    word,
    impostorIds,
    firstSpeakerId,
    context.hintIndexByWord[word.id],
    rng,
  )

  return {
    ok: true,
    deal: {
      roundId,
      settings: structuredClone(settings),
      wordId: word.id,
      impostorIds,
      firstSpeakerId,
      ...hints,
    },
  }
}

/** Prüft eine Zuteilung vor der Übernahme und beim Wiederherstellen. */
export function isConsistentDeal(deal: Deal, playerIds: readonly PlayerId[]): boolean {
  const known = new Set(playerIds)
  const impostors = new Set(deal.impostorIds)
  let word: Word
  try {
    word = getWord(deal.wordId)
  } catch {
    return false
  }
  const possibleHints: (string | null)[] = [null, word.starter, ...word.hints]
  return (
    deal.roundId !== '' &&
    impostors.size === deal.impostorIds.length &&
    impostors.size === deal.settings.impostorCount &&
    deal.impostorIds.every((id) => known.has(id)) &&
    known.has(deal.firstSpeakerId) &&
    Object.keys(deal.hintByImpostor).length === impostors.size &&
    deal.impostorIds.every((id) => possibleHints.includes(deal.hintByImpostor[id] ?? null))
  )
}

/** Eindeutige ID ohne `Math.random`, damit die Auslosung davon unberührt bleibt. */
export function createId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  return `${prefix}-${[...bytes].map((byte) => byte.toString(36).padStart(2, '0')).join('')}`
}
