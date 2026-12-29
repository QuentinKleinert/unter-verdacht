import { isAccepted } from './answers.ts'
import type { Ballot, Deal, Player, PlayerId, RoundResult, Word } from './types.ts'

/** Alle Punktwerte an einer Stelle. */
export const POINTS = {
  crewAllSuspectsRight: 2,
  crewSomeSuspectsRight: 1,
  crewTeamWin: 1,
  impostorUndetected: 2,
  impostorSolvedWord: 3,
} as const

export function isValidBallot(ballot: Ballot, playerIds: readonly PlayerId[], k: number): boolean {
  const { suspects, voterId } = ballot
  return (
    playerIds.includes(voterId) &&
    suspects.length === k &&
    new Set(suspects).size === k &&
    suspects.every((id) => id !== voterId && playerIds.includes(id))
  )
}

export function countVotes(
  playerIds: readonly PlayerId[],
  ballots: readonly Ballot[],
): Record<PlayerId, number> {
  const votes: Record<PlayerId, number> = Object.fromEntries(playerIds.map((id) => [id, 0]))
  for (const ballot of ballots) for (const id of ballot.suspects) votes[id] = (votes[id] ?? 0) + 1
  return votes
}

export type Tally = {
  votes: Record<PlayerId, number>
  /** Stimmen auf Platz k + 1. Nur wer streng mehr hat, ist eindeutig gewählt. */
  boundary: number
  accusedIds: PlayerId[]
  /** Personen, die an der Grenze um einen noch freien Platz gleichauf liegen. */
  tiedIds: PlayerId[]
}

export function tallyVotes(
  playerIds: readonly PlayerId[],
  ballots: readonly Ballot[],
  k: number,
): Tally {
  const votes = countVotes(playerIds, ballots)
  const descending = Object.values(votes).sort((a, b) => b - a)
  const boundary = descending[k] ?? 0
  const accusedIds = playerIds.filter((id) => votes[id]! > boundary)
  const tiedIds = accusedIds.length < k ? playerIds.filter((id) => votes[id] === boundary) : []
  return { votes, boundary, accusedIds, tiedIds }
}

export type Evaluation = Tally &
  Pick<RoundResult, 'winner' | 'caughtIds' | 'acceptedIds' | 'hits' | 'delta'>

export function evaluateRound(input: {
  playerIds: readonly PlayerId[]
  impostorIds: readonly PlayerId[]
  word: Word
  ballots: readonly Ballot[]
  overrides: Readonly<Record<PlayerId, boolean>>
  scoring: boolean
}): Evaluation {
  const { playerIds, ballots, word, overrides, scoring } = input
  const impostors = new Set(input.impostorIds)
  const impostorIds = playerIds.filter((id) => impostors.has(id))
  const k = impostorIds.length
  const ballotOf = new Map(ballots.map((ballot) => [ballot.voterId, ballot]))
  if (ballotOf.size !== playerIds.length || ballots.length !== playerIds.length) {
    throw new Error('Es fehlen Stimmzettel')
  }

  const tally = tallyVotes(playerIds, ballots, k)
  const accused = new Set(tally.accusedIds)
  const caughtIds = impostorIds.filter((id) => accused.has(id))
  const acceptedIds = impostorIds.filter((id) => isAccepted(ballotOf.get(id)!, word, overrides[id]))
  const crewWins = caughtIds.length === k && acceptedIds.length === 0

  const hits: Record<PlayerId, number> = {}
  const delta: Record<PlayerId, number> = {}
  for (const id of playerIds) {
    if (impostors.has(id)) {
      delta[id] =
        (caughtIds.includes(id) ? 0 : POINTS.impostorUndetected) +
        (acceptedIds.includes(id) ? POINTS.impostorSolvedWord : 0)
    } else {
      const right = ballotOf.get(id)!.suspects.filter((suspect) => impostors.has(suspect)).length
      hits[id] = right
      delta[id] =
        (right === k
          ? POINTS.crewAllSuspectsRight
          : right > 0
            ? POINTS.crewSomeSuspectsRight
            : 0) + (crewWins ? POINTS.crewTeamWin : 0)
    }
    if (!scoring) delta[id] = 0
  }

  return { ...tally, winner: crewWins ? 'crew' : 'impostors', caughtIds, acceptedIds, hits, delta }
}

export function toResult(deal: Deal, evaluation: Evaluation): RoundResult {
  return {
    roundId: deal.roundId,
    wordId: deal.wordId,
    winner: evaluation.winner,
    firstSpeakerId: deal.firstSpeakerId,
    impostorIds: [...deal.impostorIds],
    caughtIds: evaluation.caughtIds,
    acceptedIds: evaluation.acceptedIds,
    hits: evaluation.hits,
    delta: evaluation.delta,
  }
}

/** Eintrag für „Nur Karten“. Er hält fest, wer dran war, wertet aber nichts. */
export function toUnscoredResult(deal: Deal, playerIds: readonly PlayerId[]): RoundResult {
  return {
    roundId: deal.roundId,
    wordId: deal.wordId,
    winner: null,
    firstSpeakerId: deal.firstSpeakerId,
    impostorIds: [...deal.impostorIds],
    caughtIds: [],
    acceptedIds: [],
    hits: {},
    delta: Object.fromEntries(playerIds.map((id) => [id, 0])),
  }
}

export type Standing = { player: Player; total: number; rank: number; lastDelta: number }

/** Rangliste mit geteilten Plätzen (1, 1, 3). Bei Gleichstand gilt die Sitzreihenfolge. */
export function standings(players: readonly Player[], results: readonly RoundResult[]): Standing[] {
  const last = results.at(-1)
  const rows = players.map((player) => ({
    player,
    total: results.reduce((sum, result) => sum + (result.delta[player.id] ?? 0), 0),
    lastDelta: last?.delta[player.id] ?? 0,
  }))
  return rows
    .map((row) => ({ ...row, rank: 1 + rows.filter((other) => other.total > row.total).length }))
    .sort((a, b) => a.rank - b.rank)
}

export function teamScore(results: readonly RoundResult[]): { crew: number; impostors: number } {
  const wins = (team: RoundResult['winner']) => results.filter(({ winner }) => winner === team).length
  return { crew: wins('crew'), impostors: wins('impostors') }
}

export type DeltaReason = { points: number; label: string }

export function explainDelta(playerId: PlayerId, result: RoundResult): DeltaReason[] {
  const reasons: DeltaReason[] = []
  if (result.impostorIds.includes(playerId)) {
    if (!result.caughtIds.includes(playerId)) {
      reasons.push({ points: POINTS.impostorUndetected, label: 'unentdeckt geblieben' })
    }
    if (result.acceptedIds.includes(playerId)) {
      reasons.push({ points: POINTS.impostorSolvedWord, label: 'Wort erraten' })
    }
    return reasons
  }
  const right = result.hits[playerId] ?? 0
  const k = result.impostorIds.length
  if (right === k) reasons.push({ points: POINTS.crewAllSuspectsRight, label: 'richtig verdächtigt' })
  else if (right > 0) {
    reasons.push({ points: POINTS.crewSomeSuspectsRight, label: 'teilweise richtig verdächtigt' })
  }
  if (result.winner === 'crew') reasons.push({ points: POINTS.crewTeamWin, label: 'Teamsieg' })
  return reasons
}

export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`
}

export function winnerTitle(winner: RoundResult['winner'], impostorCount: number): string {
  if (winner === 'crew') return 'Die Crew gewinnt'
  return impostorCount === 1 ? 'Der Impostor gewinnt' : 'Die Impostoren gewinnen'
}

/** Kurze Begründung des Rundenergebnisses. Bei mehreren Gründen erscheinen alle. */
export function explainWinner(
  players: readonly Player[],
  impostorIds: readonly PlayerId[],
  evaluation: Pick<Evaluation, 'winner' | 'caughtIds' | 'acceptedIds' | 'tiedIds'>,
): string[] {
  const nameOf = (id: PlayerId) => players.find((player) => player.id === id)?.name ?? ''
  const ordered = players.map((player) => player.id).filter((id) => impostorIds.includes(id))
  const { caughtIds, acceptedIds, tiedIds, winner } = evaluation

  if (winner === 'crew') {
    return ordered.length === 1
      ? [`${nameOf(ordered[0]!)} wurde enttarnt und hat das Wort nicht erraten.`]
      : ['Alle Impostoren wurden enttarnt und keiner hat das Wort erraten.']
  }

  const reasons: string[] = []
  const free = ordered.filter((id) => !caughtIds.includes(id))
  const saved = free.filter((id) => tiedIds.includes(id))
  const unseen = free.filter((id) => !tiedIds.includes(id))
  if (saved.length > 0) {
    reasons.push(`Der Gleichstand hat ${joinNames(saved.map(nameOf))} gerettet.`)
  }
  if (unseen.length > 0) {
    reasons.push(
      `${joinNames(unseen.map(nameOf))} ${unseen.length === 1 ? 'blieb' : 'blieben'} unentdeckt.`,
    )
  }
  const solvedCaught = acceptedIds.filter((id) => caughtIds.includes(id))
  const solvedFree = acceptedIds.filter((id) => !caughtIds.includes(id))
  if (solvedCaught.length > 0) {
    reasons.push(
      `${joinNames(solvedCaught.map(nameOf))} ${solvedCaught.length === 1 ? 'hat' : 'haben'} das Wort trotz Enttarnung erraten.`,
    )
  }
  if (solvedFree.length > 0) {
    reasons.push(
      `${joinNames(solvedFree.map(nameOf))} ${solvedFree.length === 1 ? 'hat' : 'haben'} das Wort erraten.`,
    )
  }
  return reasons
}

export type Highlight = { label: string; names: string[]; value: string }

/** Kleine Extras fürs Finale. Nur aus echten Ergebnissen, bei Gleichstand alle Personen. */
export function highlights(players: readonly Player[], results: readonly RoundResult[]): Highlight[] {
  const best = (label: string, valueOf: (id: PlayerId) => number, unit: [string, string]) => {
    const scored = players.map((player) => ({ name: player.name, value: valueOf(player.id) }))
    const top = Math.max(0, ...scored.map((entry) => entry.value))
    if (top === 0) return []
    const names = scored.filter((entry) => entry.value === top).map((entry) => entry.name)
    return [{ label, names, value: `${top} ${top === 1 ? unit[0] : unit[1]}` }]
  }
  const sum = (fn: (result: RoundResult) => number) => results.reduce((s, r) => s + fn(r), 0)
  return [
    ...best(
      'Die meisten richtigen Verdächtigungen',
      (id) => sum((r) => r.hits[id] ?? 0),
      ['Treffer', 'Treffer'],
    ),
    ...best(
      'Am häufigsten unentdeckt geblieben',
      (id) => sum((r) => (r.impostorIds.includes(id) && !r.caughtIds.includes(id) ? 1 : 0)),
      ['Mal', 'Mal'],
    ),
    ...best(
      'Am häufigsten das Wort erraten',
      (id) => sum((r) => (r.acceptedIds.includes(id) ? 1 : 0)),
      ['Mal', 'Mal'],
    ),
  ]
}
