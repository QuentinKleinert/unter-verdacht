import { normalizeAnswer } from '../game/answers.ts'

/** So viele verschiedene Tippwörter braucht jedes Wort, damit auch große Runden abwechseln. */
export const MIN_HINTS = 20

/**
 * Inhaltliche Prüfung des Wortschatzes. Läuft im Build (`npm run check:words`) und in den Tests.
 * Die Anzahl der Kategorien und Wörter ist hier bewusst frei, damit Erweiterungen zulässig bleiben.
 */
export type BankReport = {
  problems: string[]
  counts: {
    categories: number
    words: number
    aliases: number
    hints: number
    starters: number
    familyWords: number
  }
}

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value === value.trim() && normalizeAnswer(value) !== ''

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function validateBank(bank: unknown): BankReport {
  const problems: string[] = []
  const counts = { categories: 0, words: 0, aliases: 0, hints: 0, starters: 0, familyWords: 0 }
  const report = (where: string, message: string) => problems.push(`${where}: ${message}`)

  if (!isRecord(bank)) return { problems: ['Wortschatz: Datei enthält kein Objekt'], counts }
  if (bank.schemaVersion !== 1) report('Wortschatz', 'schemaVersion muss 1 sein')
  if (bank.locale !== 'de-DE') report('Wortschatz', 'locale muss „de-DE“ sein')
  if (!Array.isArray(bank.categories) || bank.categories.length === 0) {
    report('Wortschatz', 'categories fehlt oder ist leer')
    return { problems, counts }
  }

  const categoryIds = new Set<string>()
  const wordIds = new Set<string>()
  const solutions = new Map<string, string>()
  const starters = new Map<string, string>()

  bank.categories.forEach((category: unknown, position: number) => {
    if (!isRecord(category) || !isText(category.id)) {
      report(`Kategorie ${position + 1}`, 'id fehlt')
      return
    }
    const categoryId = category.id
    counts.categories += 1
    if (categoryIds.has(categoryId)) report(categoryId, 'Kategorie-ID ist doppelt')
    categoryIds.add(categoryId)
    if (!isText(category.label)) report(categoryId, 'label fehlt')
    if (typeof category.defaultOn !== 'boolean') report(categoryId, 'defaultOn muss true oder false sein')
    if (!Array.isArray(category.words) || category.words.length === 0) {
      report(categoryId, 'words fehlt oder ist leer')
      return
    }

    category.words.forEach((word: unknown, index: number) => {
      if (!isRecord(word) || !isText(word.id)) {
        report(`${categoryId} / Wort ${index + 1}`, 'id fehlt')
        return
      }
      const where = `${categoryId} / ${word.id}`
      counts.words += 1
      if (category.defaultOn === true) counts.familyWords += 1
      if (!word.id.startsWith(`${categoryId}-`)) report(where, 'ID muss mit der Kategorie-ID beginnen')
      if (wordIds.has(word.id)) report(where, 'Wort-ID ist doppelt')
      wordIds.add(word.id)

      const aliases = Array.isArray(word.aliases) ? word.aliases : null
      if (!aliases) report(where, 'aliases muss eine Liste sein')
      const names = [word.word, ...(aliases ?? [])]
      const keys: string[] = []
      names.forEach((name) => {
        if (!isText(name)) {
          report(where, 'Lösung oder Alternative ist leer')
          return
        }
        const key = normalizeAnswer(name)
        const owner = solutions.get(key)
        if (owner) report(where, `Lösung „${name}“ gibt es schon bei ${owner}`)
        solutions.set(key, word.id as string)
        keys.push(key)
      })
      counts.aliases += aliases?.length ?? 0

      const hints = Array.isArray(word.hints) ? word.hints : []
      hints.forEach((hint) => {
        if (!isText(hint)) report(where, 'Tippwort ist leer')
        else if (/\s/u.test(hint)) report(where, `Tipp „${hint}“ ist kein einzelnes Wort`)
      })
      const texts = hints.filter(isText)
      const distinct = new Set(texts.map(normalizeAnswer)).size
      if (distinct !== texts.length) report(where, 'Tippwörter sind gleich')
      if (distinct < MIN_HINTS) {
        report(where, `braucht mindestens ${MIN_HINTS} verschiedene Tippwörter, hat ${distinct}`)
      }
      counts.hints += texts.length

      if (!isText(word.starter)) {
        report(where, 'Starthilfe fehlt')
      } else {
        counts.starters += 1
        texts.push(word.starter)
        if (!/[.!?]$/u.test(word.starter)) report(where, 'Starthilfe ist kein vollständiger Satz')
        if (word.starter.split(/\s+/u).length > 12) report(where, 'Starthilfe ist länger als 12 Wörter')
        const key = normalizeAnswer(word.starter)
        const owner = starters.get(key)
        if (owner) report(where, `Starthilfe gibt es schon bei ${owner}`)
        starters.set(key, word.id)
      }

      texts.forEach((text) => {
        if (keys.some((key) => normalizeAnswer(text).includes(key))) {
          report(where, `Tipp „${text}“ enthält die Lösung`)
        }
      })
    })
  })

  return { problems, counts }
}
