import { visibleLength } from './answers.ts'
import type { Player } from './types.ts'

export const MAX_NAME_LENGTH = 30

/** Unsichtbare Steuerzeichen könnten zwei gleich aussehende Namen unterscheiden. */
const INVISIBLE = /[\p{Cc}\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu

export function cleanName(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/\s+/gu, ' ')
    .replace(INVISIBLE, '')
    .trim()
}

export function nameKey(name: string): string {
  return cleanName(name).toLocaleLowerCase('de-DE')
}

export type NameProblem = 'empty' | 'tooLong' | 'duplicate'

export function checkName(raw: string, taken: Iterable<string>): NameProblem | null {
  const name = cleanName(raw)
  if (!/[\p{L}\p{N}\p{S}\p{P}]/u.test(name)) return 'empty'
  if (visibleLength(name) > MAX_NAME_LENGTH) return 'tooLong'
  const key = nameKey(name)
  for (const other of taken) if (nameKey(other) === key) return 'duplicate'
  return null
}

export function explainNameProblem(problem: NameProblem, raw: string): string {
  const name = cleanName(raw)
  switch (problem) {
    case 'empty':
      return 'Gib einen Namen ein.'
    case 'tooLong':
      return `Der Name ist zu lang. Höchstens ${MAX_NAME_LENGTH} Zeichen.`
    case 'duplicate':
      return `„${name}“ sitzt schon am Tisch. Wie wäre es mit „${name} K.“?`
  }
}

export type ParsedName = { name: string; problem: Exclude<NameProblem, 'empty'> | null }

/** Eine Zeile pro Name oder durch Kommas getrennt. Leere Einträge zählen nicht. */
export function parseNames(raw: string, taken: string[]): ParsedName[] {
  const accepted = [...taken]
  const parsed: ParsedName[] = []
  for (const part of raw.split(/[\n\r,;]+/u)) {
    const name = cleanName(part)
    const problem = checkName(name, accepted)
    if (problem === 'empty') continue
    if (problem === null) accepted.push(name)
    parsed.push({ name, problem })
  }
  return parsed
}

export function initials(name: string): string {
  const parts = cleanName(name)
    .split(/[\s-]+/u)
    .filter(Boolean)
  const first = [...(parts[0] ?? '')][0] ?? '?'
  const second = parts.length > 1 ? [...parts[parts.length - 1]!][0]! : ''
  return (first + second).toLocaleUpperCase('de-DE')
}

export function movePlayer(players: Player[], from: number, to: number): Player[] {
  if (from === to || !players[from] || to < 0 || to >= players.length) return players
  const next = [...players]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return next
}
