import { useGame } from '../game-context.ts'
import { isCardsOnly } from '../game/reducer.ts'

/** Öffentliche Angaben zur Runde, z. B. „Spielrunde 3 von 10 · 1 Impostor“. */
export function RoundStatus() {
  const { state } = useGame()
  const settings = state.round?.deal.settings ?? state.settings
  const scored = state.results.some((result) => result.roundId === state.round?.deal.roundId)
  const number = state.results.length + (scored ? 0 : 1)
  const { impostorCount } = settings
  const roundLimit = isCardsOnly(settings) ? null : settings.roundLimit
  return (
    <>
      <span className="nowrap">
        Spielrunde {number}
        {roundLimit !== null && ` von ${roundLimit}`} ·
      </span>{' '}
      <span className="nowrap">
        {impostorCount} {impostorCount === 1 ? 'Impostor' : 'Impostoren'}
      </span>
    </>
  )
}
