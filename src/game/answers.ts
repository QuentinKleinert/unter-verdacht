import type { Ballot, Word } from './types.ts'

/** Dieselbe Normalisierung gilt für die Datenprüfung und für die Auflösung im Spiel. */
export function normalizeAnswer(raw: string): string {
  return raw
    .normalize('NFC')
    .toLocaleLowerCase('de-DE')
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('ß', 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

/** Vorschlag der App. Verglichen wird nur mit dem Lösungswort und seinen Aliassen. */
export function matchesWord(raw: string | null, word: Word): boolean {
  if (raw === null) return false
  const guess = normalizeAnswer(raw)
  if (guess === '') return false
  return [word.word, ...word.aliases].some((solution) => normalizeAnswer(solution) === guess)
}

/** Endgültige Wertung eines Versuchs. Die Gruppe darf überstimmen, ein Pass bleibt falsch. */
export function isAccepted(ballot: Ballot, word: Word, override: boolean | undefined): boolean {
  if (ballot.text === null) return false
  return override ?? matchesWord(ballot.text, word)
}

export const MAX_ANSWER_LENGTH = 60

/** Zählt sichtbare Zeichen, damit zusammengesetzte Zeichen und Emojis als eines gelten. */
export function visibleLength(text: string): number {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return [...new Intl.Segmenter('de', { granularity: 'grapheme' }).segment(text)].length
  }
  return [...text].length
}

export function isValidAnswerText(text: string): boolean {
  const length = visibleLength(text.trim())
  return length >= 1 && length <= MAX_ANSWER_LENGTH
}
