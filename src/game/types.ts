export type PlayerId = string
export type Player = { id: PlayerId; name: string }

export type Word = {
  id: string
  word: string
  aliases: string[]
  hints: [string, string, ...string[]]
  starter: string
}

export type Category = {
  id: string
  label: string
  defaultOn: boolean
  words: Word[]
}

export type TalkMode =
  | { kind: 'laps'; count: number }
  | { kind: 'timer'; seconds: number }
  | { kind: 'free' }
  /** Nur Karten: Die App verteilt die Rollen, alles andere passiert am Tisch. */
  | { kind: 'cards' }

export type HintMode = 'none' | 'starterOnly' | 'word' | 'wordWithStarter' | 'sentence'

export type Settings = {
  impostorCount: number
  /** `null` bedeutet „Endlos“. */
  roundLimit: number | null
  talk: TalkMode
  hints: HintMode
  revealCategory: boolean
  categoryIds: string[]
  draw: 'random' | 'balanced'
  scoring: boolean
  publicBallots: boolean
}

export type Ballot = {
  voterId: PlayerId
  suspects: PlayerId[]
  /** `null` bedeutet „Ich passe“. */
  text: string | null
}

/** Unveränderliche Zuteilung einer Spielrunde. Entsteht genau einmal vor der ersten Übergabe. */
export type Deal = {
  roundId: string
  settings: Settings
  wordId: string
  impostorIds: PlayerId[]
  firstSpeakerId: PlayerId
  hintByImpostor: Record<PlayerId, string | null>
  /** Index des ersten gezogenen Tippworts. `null`, wenn in dieser Runde niemand ein Tippwort sieht. */
  hintIndex: number | null
  /** Fassung des Wortes beim Austeilen. Fehlt bei Runden aus früheren Versionen der App. */
  wordVersion?: string
}

export type RoundResult = {
  roundId: string
  wordId: string
  /** `null` bei „Nur Karten“: Dort entscheidet die Runde selbst, wer gewonnen hat. */
  winner: 'crew' | 'impostors' | null
  firstSpeakerId: PlayerId
  impostorIds: PlayerId[]
  caughtIds: PlayerId[]
  acceptedIds: PlayerId[]
  /** Zahl der richtig verdächtigten Impostoren je Crewmitglied. */
  hits: Record<PlayerId, number>
  /** Persönliche Punkte. Ohne Punktewertung überall 0. */
  delta: Record<PlayerId, number>
}

export type Clock =
  | { status: 'idle'; remainingMs: number }
  | { status: 'running'; deadlineMs: number }
  | { status: 'paused'; remainingMs: number }
  | { status: 'expired' }

export type TalkState =
  | { kind: 'laps'; lap: number; total: number }
  | { kind: 'timer'; clock: Clock }
  | { kind: 'free' }
  | { kind: 'cards' }

export type ActiveRound = {
  deal: Deal
  talk: TalkState
  ballots: Ballot[]
  /** Gruppenentscheidungen, getrennt vom unveränderten Originaltext. */
  overrides: Record<PlayerId, boolean>
}

export type RevealStage = 1 | 2 | 3
/** Auflösung bei „Nur Karten“: erst die Impostoren, dann das Wort. */
export type SolutionStage = 1 | 2

export type Phase =
  | { name: 'LOBBY' }
  /** Geschlossene Karte. `seen`: Diese Person hat schon nachgesehen und darf weitergeben. */
  | { name: 'DEAL_GATE'; index: number; seen: boolean }
  /** Offene Karte. `seen` beschreibt den Stand vor dem Öffnen, damit sich dabei nichts verschiebt. */
  | { name: 'DEAL_PRIVATE'; index: number; seen: boolean }
  | { name: 'TABLE_READY' }
  | { name: 'TALK' }
  | { name: 'DISCUSS' }
  | { name: 'VOTE_GATE'; index: number }
  | { name: 'VOTE_PRIVATE'; index: number }
  | { name: 'REVEAL_READY' }
  | { name: 'REVEAL'; stage: RevealStage }
  | { name: 'ROUND_RESULT' }
  /** Nur Karten: Alle haben nachgesehen, gespielt wird am Tisch. */
  | { name: 'PLAY' }
  | { name: 'SOLUTION'; stage: SolutionStage }
  | { name: 'BETWEEN_ROUNDS' }
  | { name: 'ROUND_VOIDED' }
  | { name: 'FINAL'; reason: 'complete' | 'ended' | 'group' }

export type ImpostorAdjustment = { from: number; to: number; people: number }

export type GameState = {
  schemaVersion: 1
  phase: Phase
  /** Stabile Personen in Sitzreihenfolge. */
  players: Player[]
  /** Aktuelle Regeln. Eine laufende Runde nutzt ausschließlich `round.deal.settings`. */
  settings: Settings
  /** Zuletzt gültige Werte, damit ein Moduswechsel sie nicht vergisst. */
  talkMemory: { count: number; seconds: number }
  usedWordIds: string[]
  lastWordId: string | null
  hintIndexByWord: Record<string, number>
  /** Alle zuletzt für dieses Wort verteilten Tippwort-Indizes. Fehlt bei früheren Partien. */
  recentHintsByWord?: Record<string, number[]>
  /** Bestätigte Spielrunden. Punkte und Rolleneinsätze werden nur hieraus berechnet. */
  results: RoundResult[]
  round: ActiveRound | null
  exampleSeen: boolean
  rulesSeen: boolean
  adjustment: ImpostorAdjustment | null
}

type RoundEvent = { roundId: string }
type PersonEvent = RoundEvent & { playerId: PlayerId }

export type GameAction =
  | { type: 'SET_PLAYERS'; players: Player[] }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<Settings> }
  | { type: 'DISMISS_ADJUSTMENT' }
  | { type: 'EXAMPLE_SEEN' }
  | { type: 'RULES_SEEN' }
  | { type: 'START'; deal: Deal }
  | { type: 'NEXT_ROUND'; deal: Deal }
  | { type: 'REMATCH'; deal: Deal }
  | { type: 'RESHUFFLE_WORDS' }
  | { type: 'FORGET_WORDS' }
  | ({ type: 'OPEN_GATE' } & PersonEvent)
  | ({ type: 'CARD_OPEN' } & PersonEvent)
  | ({ type: 'CARD_CLOSE' } & PersonEvent)
  | ({ type: 'PASS' } & PersonEvent)
  | ({ type: 'BEGIN' } & RoundEvent)
  | ({ type: 'SHOW_SOLUTION'; to: SolutionStage } & RoundEvent)
  | ({ type: 'LAP_DONE'; lap: number } & RoundEvent)
  | ({ type: 'TIMER_START'; now: number } & RoundEvent)
  | ({ type: 'TIMER_PAUSE'; now: number } & RoundEvent)
  | ({ type: 'TIMER_EXPIRE'; now: number } & RoundEvent)
  | ({ type: 'TIMER_EXTEND'; now: number } & RoundEvent)
  | ({ type: 'FINISH_TALK'; now: number } & RoundEvent)
  | ({ type: 'STEP_BACK' } & RoundEvent)
  | ({ type: 'OPEN_VOTE' } & RoundEvent)
  | ({ type: 'SUBMIT_BALLOT'; ballot: Ballot } & RoundEvent)
  | ({ type: 'REVEAL_NEXT'; to: RevealStage } & RoundEvent)
  | ({ type: 'SET_ACCEPTED'; accepted: boolean } & PersonEvent)
  | ({ type: 'CONFIRM_SCORE' } & RoundEvent)
  | ({ type: 'LEAVE_RESULT' } & RoundEvent)
  | ({ type: 'VOID_ROUND' } & RoundEvent)
  | { type: 'END_GAME'; reason: 'ended' | 'group' }
  | { type: 'TO_LOBBY' }
  | { type: 'LOCK_PRIVATE' }
  | { type: 'RESTORE'; state: GameState }
