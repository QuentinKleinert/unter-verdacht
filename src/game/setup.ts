import { familyCategoryIds, hasCategory, sameSelection } from '../data/catalog.ts'
import { formatSeconds, isValidTimer } from './clock.ts'
import { checkName } from './names.ts'
import type { HintMode, Player, Settings, TalkMode } from './types.ts'

export const MIN_PLAYERS = 3
export const MAX_LAPS = 5
export const MAX_ROUNDS = 99
export const LONG_WAIT_FROM = 13

/** Die Crew muss immer größer sein als das Impostor-Team. */
export function maxImpostors(people: number): number {
  return Math.max(1, Math.floor((people - 1) / 2))
}

export function recommendedImpostors(people: number): number {
  if (people <= 6) return 1
  if (people <= 10) return 2
  return Math.min(maxImpostors(people), Math.round(people / 4))
}

export const defaultSettings: Settings = {
  impostorCount: 1,
  roundLimit: 10,
  talk: { kind: 'laps', count: 2 },
  hints: 'wordWithStarter',
  revealCategory: false,
  categoryIds: [...familyCategoryIds],
  draw: 'balanced',
  scoring: true,
  publicBallots: false,
}

export const defaultTalkMemory = { count: 2, seconds: 180 }

export type PresetId = 'family' | 'cards' | 'quick' | 'poker'
export type Preset = {
  id: PresetId
  label: string
  /** Zwei kurze Zeilen für die Schaltfläche. */
  summary: [string, string]
  patch: Pick<Settings, 'talk' | 'hints' | 'categoryIds' | 'revealCategory'> &
    Partial<Pick<Settings, 'roundLimit'>>
}

export const presets: Preset[] = [
  {
    id: 'family',
    label: 'Familienabend',
    summary: ['10 Runden', '2 Umläufe'],
    patch: {
      roundLimit: 10,
      talk: { kind: 'laps', count: 2 },
      hints: 'wordWithStarter',
      categoryIds: [...familyCategoryIds],
      revealCategory: false,
    },
  },
  {
    id: 'cards',
    label: 'Einfach zocken',
    summary: ['nur Karten', 'ohne Abstimmung'],
    patch: {
      talk: { kind: 'cards' },
      hints: 'word',
      categoryIds: [...familyCategoryIds],
      revealCategory: false,
    },
  },
  {
    id: 'quick',
    label: 'Schnelle Runde',
    summary: ['1 Runde', 'Timer 01:30'],
    patch: {
      roundLimit: 1,
      talk: { kind: 'timer', seconds: 90 },
      hints: 'word',
      categoryIds: [...familyCategoryIds],
      revealCategory: false,
    },
  },
  {
    id: 'poker',
    label: 'Pokerface',
    summary: ['5 Runden', 'ohne Tipps'],
    patch: {
      roundLimit: 5,
      talk: { kind: 'laps', count: 1 },
      hints: 'none',
      categoryIds: [...familyCategoryIds],
      revealCategory: false,
    },
  },
]

export function sameTalk(a: TalkMode, b: TalkMode): boolean {
  if (a.kind === 'laps' && b.kind === 'laps') return a.count === b.count
  if (a.kind === 'timer' && b.kind === 'timer') return a.seconds === b.seconds
  return a.kind === b.kind
}

/** `null` bedeutet „Eigene Regeln“. */
export function matchPreset(settings: Settings): PresetId | null {
  const match = presets.find(
    ({ patch }) =>
      (patch.roundLimit === undefined || patch.roundLimit === settings.roundLimit) &&
      sameTalk(patch.talk, settings.talk) &&
      patch.hints === settings.hints &&
      patch.revealCategory === settings.revealCategory &&
      sameSelection(patch.categoryIds, settings.categoryIds),
  )
  return match?.id ?? null
}

export const hintLabels: Record<HintMode, { label: string; detail: string }> = {
  wordWithStarter: {
    label: 'Wort + Starthilfe',
    detail: 'Verschiedene Wörter. Wer anfängt, bekommt einen Satz.',
  },
  word: { label: 'Ein Wort', detail: 'Jeder bekommt ein anderes Wort, solange der Vorrat reicht.' },
  sentence: { label: 'Kurzer Satz', detail: 'Ein Satz. Bei mehreren Impostoren je eine Frage mit zwei Wörtern.' },
  starterOnly: {
    label: 'Nur Starthilfe',
    detail: 'Nur ein Impostor, der anfängt, bekommt einen Satz.',
  },
  none: { label: 'Aus', detail: 'Kein Tipp, auch nicht zum Anfangen.' },
}

export function describeTalk(talk: TalkMode): string {
  switch (talk.kind) {
    case 'laps':
      return talk.count === 1 ? '1 Hinweisrunde' : `${talk.count} Hinweisrunden`
    case 'timer':
      return `Timer ${formatSeconds(talk.seconds)}`
    case 'free':
      return 'Frei'
    case 'cards':
      return 'Nur Karten'
  }
}

export function describeLength(limit: number | null): string {
  if (limit === null) return 'Endlos'
  return limit === 1 ? '1 Spielrunde' : `${limit} Spielrunden`
}

export function isValidTalk(talk: TalkMode): boolean {
  switch (talk.kind) {
    case 'laps':
      return Number.isInteger(talk.count) && talk.count >= 1 && talk.count <= MAX_LAPS
    case 'timer':
      return isValidTimer(talk.seconds)
    case 'free':
    case 'cards':
      return true
  }
}

export function isValidRoundLimit(limit: number | null): boolean {
  return limit === null || (Number.isInteger(limit) && limit >= 1 && limit <= MAX_ROUNDS)
}

/** Konkrete Abhilfe für den Hinweis unter dem Startknopf. `null` heißt startklar. */
export function setupProblem(players: Player[], settings: Settings): string | null {
  if (players.length < MIN_PLAYERS) {
    const missing = MIN_PLAYERS - players.length
    return missing === 1 ? 'Noch 1 Person hinzufügen' : `Noch ${missing} Personen hinzufügen`
  }
  const names: string[] = []
  for (const player of players) {
    if (checkName(player.name, names) !== null) return `Prüfe den Namen „${player.name}“`
    names.push(player.name)
  }
  if (settings.categoryIds.length === 0) return 'Wähle mindestens eine Kategorie'
  if (!settings.categoryIds.every(hasCategory)) return 'Wähle die Kategorien neu aus'
  const { impostorCount } = settings
  const limit = maxImpostors(players.length)
  if (!Number.isInteger(impostorCount) || impostorCount < 1 || impostorCount > limit) {
    return `Wähle höchstens ${limit} ${limit === 1 ? 'Impostor' : 'Impostoren'}`
  }
  if (!isValidTalk(settings.talk)) return 'Stelle eine Zeit zwischen 00:15 und 59:59 ein'
  if (!isValidRoundLimit(settings.roundLimit)) return `Wähle 1 bis ${MAX_ROUNDS} Spielrunden`
  return null
}

/** Satz 3 der Kurzregeln richtet sich nach der gewählten Spielart. */
export function listenRule(talk: TalkMode): string {
  switch (talk.kind) {
    case 'laps':
      if (talk.count === 1) return 'Jeder sagt genau ein Wort. Danach dürft ihr diskutieren.'
      if (talk.count === 2) {
        return 'In der zweiten Runde muss jeder ein neues Wort finden. Danach dürft ihr diskutieren.'
      }
      return `Ihr sprecht ${talk.count} Runden. In jeder muss jeder ein neues Wort finden. Danach dürft ihr diskutieren.`
    case 'timer':
      return `Ihr habt ${formatSeconds(talk.seconds)} Minuten. Jeder Umlauf braucht neue Wörter. Danach dürft ihr diskutieren.`
    case 'free':
      return 'Wie viele Umläufe ihr sprecht, entscheidet ihr selbst. Jeder Umlauf braucht neue Wörter. Danach dürft ihr diskutieren.'
    case 'cards':
      return 'Wie viele Umläufe ihr sprecht, entscheidet ihr selbst. Danach diskutiert ihr, so lange ihr wollt.'
  }
}
