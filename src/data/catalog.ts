import type { Category, Word } from '../game/types.ts'
import bank from './Impostor-Wortschatz.json' with { type: 'json' }

// Struktur und Inhalt prüft `npm run check:words` vor jedem Build.
export const categories = bank.categories as unknown as Category[]

const wordIndex = new Map<string, { word: Word; category: Category }>()
for (const category of categories) {
  for (const word of category.words) wordIndex.set(word.id, { word, category })
}

const categoryIndex = new Map(categories.map((category) => [category.id, category]))

export const allCategoryIds = categories.map((category) => category.id)
export const familyCategoryIds = categories.filter((c) => c.defaultOn).map((c) => c.id)

/** Wort aus der Hilfe („Eine Runde zum Vorlesen“). */
export const EXAMPLE_WORD_ID = 'film-01'

export function hasWord(wordId: string): boolean {
  return wordIndex.has(wordId)
}

export function hasCategory(categoryId: string): boolean {
  return categoryIndex.has(categoryId)
}

export function getWord(wordId: string): Word {
  const entry = wordIndex.get(wordId)
  if (!entry) throw new Error('Unbekannte Wort-ID')
  return entry.word
}

export function getCategoryOf(wordId: string): Category {
  const entry = wordIndex.get(wordId)
  if (!entry) throw new Error('Unbekannte Wort-ID')
  return entry.category
}

export function wordsIn(categoryIds: readonly string[]): Word[] {
  const wanted = new Set(categoryIds)
  return categories.filter((c) => wanted.has(c.id)).flatMap((c) => c.words)
}

export function countWords(categoryIds: readonly string[]): number {
  const wanted = new Set(categoryIds)
  return categories.reduce((sum, c) => sum + (wanted.has(c.id) ? c.words.length : 0), 0)
}

export function sameSelection(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a)
  const right = new Set(b)
  return left.size === right.size && [...left].every((id) => right.has(id))
}

export function describeCategories(categoryIds: readonly string[]): string {
  if (sameSelection(categoryIds, familyCategoryIds)) return 'Familienmix'
  if (categoryIds.length === categories.length) return 'Alle Kategorien'
  if (categoryIds.length === 0) return 'Keine Kategorie'
  if (categoryIds.length === 1) return categoryIndex.get(categoryIds[0]!)?.label ?? '1 Kategorie'
  return `${categoryIds.length} Kategorien`
}
