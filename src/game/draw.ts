import { EXAMPLE_WORD_ID, getWord, hasWord, wordsIn } from '../data/catalog.ts'
import { normalizeAnswer } from './answers.ts'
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

/** Erst alle unverbrauchten Einträge, dann die aus der letzten Runde, dann neu mischen. */
function takeIndices(length: number, count: number, recent: readonly number[], rng: Rng): number[] {
  if (count === 0) return []
  if (length < 1) throw new Error('Keine Tipps verfügbar')
  const all = Array.from({ length }, (_, i) => i)
  const previous = new Set(recent)
  let pool = all.filter((i) => !previous.has(i))
  let deferred = all.filter((i) => previous.has(i))
  const drawn: number[] = []
  while (drawn.length < count) {
    if (!pool.length) {
      pool = deferred.length ? deferred : [...all]
      deferred = []
    }
    const [index] = pool.splice(pickIndex(pool.length, rng), 1)
    drawn.push(index!)
  }
  return drawn
}

/**
 * Bei mehreren Satzkarten bekommt jede Person ein eigenes Paar. Die Paare entstehen wie ein
 * Turnierplan: In jedem Durchgang kommt jedes Tippwort höchstens einmal vor. So überschneiden
 * sich die Karten erst, wenn alle Wörter einmal verteilt sind, und dann so wenig wie möglich.
 */
function pairQuestions(word: Word, order: readonly number[]): string[] {
  const solutions = [word.word, ...word.aliases].map(normalizeAnswer)
  // Jedes Tippwort nur einmal umformen, nicht für jede der gut 200 möglichen Fragen.
  const keys = word.hints.map(normalizeAnswer)
  // Benachbarte Einträge spielen den ersten Durchgang. Eine ungerade Zahl bekommt ein Freilos.
  const seats: (number | null)[] = order.filter((_, i) => i % 2 === 0)
  const opposite: (number | null)[] = order.filter((_, i) => i % 2 === 1)
  if (opposite.length < seats.length) opposite.push(null)
  const result: string[] = []
  for (let turn = 0; turn < Math.max(1, order.length - 1 + (order.length % 2)); turn += 1) {
    seats.forEach((a, i) => {
      const b = opposite[i]!
      if (a === null || b === null) return
      // Feste Reihenfolge, damit ein vertauschtes Paar nie als zweiter Tipp zählt.
      const [first, second] = a < b ? [a, b] : [b, a]
      const key = `wasverbindet${keys[first]}und${keys[second]}`
      if (solutions.some((solution) => key.includes(solution))) return
      result.push(`Was verbindet „${word.hints[first]}“ und „${word.hints[second]}“?`)
    })
    // Der erste Platz bleibt fest, alle anderen rücken im Kreis eins weiter.
    seats.splice(1, 0, opposite.shift()!)
    opposite.push(seats.pop()!)
  }
  return result.length > 0 ? result : [word.starter]
}

function hintKind(
  mode: Settings['hints'],
  starts: boolean,
  count: number,
): 'none' | 'word' | 'starter' | 'pair' {
  switch (mode) {
    case 'none':
      return 'none'
    case 'starterOnly':
      return starts ? 'starter' : 'none'
    case 'word':
      return 'word'
    case 'wordWithStarter':
      return starts ? 'starter' : 'word'
    case 'sentence':
      return count === 1 ? 'starter' : 'pair'
  }
}

export function planHints(
  settings: Settings,
  word: Word,
  impostorIds: readonly PlayerId[],
  firstSpeakerId: PlayerId,
  lastIndex: number | undefined,
  rng: Rng,
  recent?: readonly number[],
): HintPlan {
  const kinds = impostorIds.map((id) =>
    hintKind(settings.hints, id === firstSpeakerId, impostorIds.length),
  )
  const count = kinds.filter((kind) => kind === 'word').length
  const previous = recent ?? (lastIndex === undefined ? [] : [lastIndex])
  const indices = takeIndices(word.hints.length, count, previous, rng)
  const size = word.hints.length
  const pairs = kinds.includes('pair') ? pairQuestions(word, takeIndices(size, size, [], rng)) : []
  let next = 0
  const hintByImpostor: Record<PlayerId, string | null> = {}
  impostorIds.forEach((id, i) => {
    switch (kinds[i]) {
      case 'none':
        hintByImpostor[id] = null
        break
      case 'starter':
        hintByImpostor[id] = word.starter
        break
      case 'word':
        hintByImpostor[id] = word.hints[indices[next++]!]!
        break
      case 'pair':
        hintByImpostor[id] = pairs[i % pairs.length]!
        break
    }
  })
  return { hintByImpostor, hintIndex: indices[0] ?? null }
}

function validHints(deal: Deal, word: Word): boolean {
  const { impostorIds, firstSpeakerId, hintByImpostor, settings } = deal
  const seen = new Set<string>()
  const multi = settings.hints === 'sentence' && impostorIds.length > 1
  const pool = multi ? pairQuestions(word, [...word.hints.keys()]) : word.hints
  let first: number | null = null
  for (const id of impostorIds) {
    if (!Object.hasOwn(hintByImpostor, id)) return false
    const hint = hintByImpostor[id]
    const kind = hintKind(settings.hints, id === firstSpeakerId, impostorIds.length)
    if (kind === 'none' || kind === 'starter') {
      if (hint !== (kind === 'none' ? null : word.starter)) return false
    } else {
      if (typeof hint !== 'string' || !pool.includes(hint)) return false
      if (seen.size === pool.length) seen.clear()
      if (seen.has(hint)) return false
      seen.add(hint)
      if (first === null && kind === 'word') first = word.hints.indexOf(hint)
    }
  }
  return first === deal.hintIndex
}

/**
 * Kurzer Fingerabdruck des Wortstands (FNV-1a). Er steht in jeder Zuteilung. So lässt sich beim
 * Laden erkennen, ob die Karten noch mit einer früheren Fassung des Wortschatzes verteilt wurden.
 */
export function wordVersion({ word, aliases, hints, starter }: Word): string {
  let hash = 0x811c9dc5
  for (const char of JSON.stringify([word, aliases, hints, starter])) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

export type DrawContext = Pick<
  GameState,
  | 'players'
  | 'settings'
  | 'usedWordIds'
  | 'lastWordId'
  | 'hintIndexByWord'
  | 'recentHintsByWord'
  | 'results'
  | 'exampleSeen'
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
    context.recentHintsByWord?.[word.id],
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
      wordVersion: wordVersion(word),
    },
  }
}

/** Rollen, Startperson und Zahl der Tippkarten. Unabhängig vom Text der Tipps. */
function wordOfSoundDeal(deal: Deal, playerIds: readonly PlayerId[]): Word | null {
  const known = new Set(playerIds)
  const impostors = new Set(deal.impostorIds)
  const sound =
    hasWord(deal.wordId) &&
    deal.roundId !== '' &&
    impostors.size === deal.impostorIds.length &&
    impostors.size === deal.settings.impostorCount &&
    deal.impostorIds.every((id) => known.has(id)) &&
    known.has(deal.firstSpeakerId) &&
    Object.keys(deal.hintByImpostor).length === impostors.size &&
    deal.impostorIds.every((id) => Object.hasOwn(deal.hintByImpostor, id))
  return sound ? getWord(deal.wordId) : null
}

/** Prüft eine frische Zuteilung vor der Übernahme, streng nach heutigem Wortschatz. */
export function isConsistentDeal(deal: Deal, playerIds: readonly PlayerId[]): boolean {
  const word = wordOfSoundDeal(deal, playerIds)
  return word !== null && validHints(deal, word)
}

/** Länger als jede Starthilfe und jede Satzfrage. */
const MAX_HINT_LENGTH = 160

/**
 * Prüft eine gespeicherte Zuteilung. Wurde sie mit einer früheren Fassung des Wortes verteilt,
 * dürfen Tipps von damals weiterleben: Ein Tippwort kann inzwischen fehlen, und früher sahen alle
 * Impostoren dasselbe. Die Karten bleiben dann genau so, wie die Runde sie schon kennt. Geprüft
 * wird nur, wer überhaupt einen Tipp haben darf und dass keiner die Lösung verrät.
 */
export function isRestorableDeal(deal: Deal, playerIds: readonly PlayerId[]): boolean {
  const word = wordOfSoundDeal(deal, playerIds)
  if (word === null) return false
  if (deal.wordVersion === wordVersion(word)) return validHints(deal, word)
  const solutions = [word.word, ...word.aliases].map(normalizeAnswer)
  return deal.impostorIds.every((id) => {
    const hint = deal.hintByImpostor[id]!
    const kind = hintKind(deal.settings.hints, id === deal.firstSpeakerId, deal.impostorIds.length)
    if (kind === 'none') return hint === null
    if (typeof hint !== 'string' || hint.length > MAX_HINT_LENGTH) return false
    const key = normalizeAnswer(hint)
    return key !== '' && !solutions.some((solution) => key.includes(solution))
  })
}

/** Eindeutige ID ohne `Math.random`, damit die Auslosung davon unberührt bleibt. */
export function createId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  return `${prefix}-${[...bytes].map((byte) => byte.toString(36).padStart(2, '0')).join('')}`
}
