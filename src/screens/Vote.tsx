import { Check, EyeOff, Headphones, Search, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { FitText } from '../components/FitText.tsx'
import { PrivateBar, PublicBar, Screen } from '../components/Screen.tsx'
import { Envelope } from '../components/SecretCard.tsx'
import { Button, IconButton } from '../components/ui.tsx'
import { stepKey, useGame } from '../game-context.ts'
import { isValidAnswerText, MAX_ANSWER_LENGTH, visibleLength } from '../game/answers.ts'
import { nameKey } from '../game/names.ts'
import { joinNames } from '../game/scoring.ts'
import type { Player, PlayerId } from '../game/types.ts'
import type { VoteDraft } from './draft.ts'
import { RoundStatus } from './RoundStatus.tsx'
import styles from './Vote.module.css'

const SEARCH_FROM = 10

/** Neutrale Übergabe vor dem Stimmzettel, ohne jeden Hinweis auf Rollen. */
export function BallotGate({
  player,
  position,
  total,
  onMenu,
  onBack,
}: {
  player: Player
  position: number
  total: number
  onMenu: () => void
  onBack?: () => void
}) {
  const { state, dispatch } = useGame()
  const { roundId } = state.round!.deal
  return (
    <Screen
      width="card"
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      before={`Stimmzettel ${position} von ${total}`}
      heading={
        <>
          Gib das Gerät an <span className="visually-hidden">{player.name}</span>
        </>
      }
      headingClass={styles.handover}
      actions={
        <>
          <Button
            variant="primary"
            wide
            onClick={() => dispatch({ type: 'OPEN_GATE', roundId, playerId: player.id })}
          >
            Ich bin {player.name}
          </Button>
          {onBack ? (
            <Button variant="quiet" wide onClick={onBack}>
              Zurück zur Diskussion
            </Button>
          ) : (
            <p className={styles.hint}>
              <Headphones size={18} aria-hidden="true" /> Bei Sprachausgabe bitte Kopfhörer verwenden
            </p>
          )}
        </>
      }
    >
      <Envelope>
        <span className={styles.labelSmall}>Geheime Wahl</span>
        <FitText max={48} min={24} lines={2} as="span">
          {player.name}
        </FitText>
      </Envelope>
    </Screen>
  )
}

export function VotePrivate({
  player,
  draft,
  onDraft,
}: {
  player: Player
  draft: VoteDraft
  onDraft: (draft: VoteDraft | null) => void
}) {
  const { state, dispatch } = useGame()
  const [checking, setChecking] = useState(false)
  const [tried, setTried] = useState(false)
  const { deal } = state.round!
  const { roundId } = deal
  const k = deal.settings.impostorCount
  const isImpostor = deal.impostorIds.includes(player.id)
  const step = `${stepKey(state)}:${checking ? 'pruefen' : 'waehlen'}`

  const missing = k - draft.suspects.length
  const textReady = draft.pass || isValidAnswerText(draft.text)
  const problem =
    missing > 0
      ? `Wähle noch ${missing} ${missing === 1 ? 'Person' : 'Personen'}`
      : !textReady
        ? visibleLength(draft.text.trim()) > MAX_ANSWER_LENGTH
          ? `Höchstens ${MAX_ANSWER_LENGTH} Zeichen`
          : 'Schreib etwas oder tippe auf „Ich passe“'
        : null

  const cover = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    dispatch({ type: 'LOCK_PRIVATE' })
  }

  useEffect(() => {
    const lock = () => dispatch({ type: 'LOCK_PRIVATE' })
    window.addEventListener('blur', lock)
    return () => window.removeEventListener('blur', lock)
  }, [dispatch])

  const check = () => {
    if (problem) {
      setTried(true)
      return
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setChecking(true)
  }

  const submit = () => {
    onDraft(null)
    dispatch({
      type: 'SUBMIT_BALLOT',
      roundId,
      ballot: {
        voterId: player.id,
        suspects: draft.suspects,
        text: draft.pass ? null : draft.text,
      },
    })
  }

  const bar = (
    <PrivateBar
      action={
        <Button icon={<EyeOff size={20} aria-hidden="true" />} onClick={cover}>
          Verdecken
        </Button>
      }
    >
      Stimmzettel {state.players.indexOf(player) + 1} von {state.players.length} · {player.name}
    </PrivateBar>
  )

  if (checking) {
    const names = draft.suspects.map((id) => state.players.find((p) => p.id === id)!.name)
    return (
      <Screen
        width="card"
        step={step}
        topbar={bar}
        heading="Stimmt das so?"
        after="Nach der Abgabe lässt sich nichts mehr ändern."
        actions={
          <>
            <Button variant="primary" wide onClick={submit}>
              Verbindlich abgeben
            </Button>
            <Button wide onClick={() => setChecking(false)}>
              Ändern
            </Button>
          </>
        }
      >
        <dl className={`${styles.review} on-paper`}>
          <div>
            <dt>Dein Verdacht</dt>
            <dd className="name">{joinNames(names)}</dd>
          </div>
          <div>
            <dt>{isImpostor ? 'Deine Lösung' : 'Dein Tarnwort'}</dt>
            <dd className="name">{draft.pass ? 'Ich passe' : `„${draft.text.trim()}“`}</dd>
          </div>
        </dl>
      </Screen>
    )
  }

  return (
    <Screen
      width="card"
      step={step}
      topbar={bar}
      heading={k === 1 ? 'Wen verdächtigst du?' : `Wähle ${k} Verdächtige`}
      headingClass={styles.question}
      actions={
        <>
          <p className={styles.problem} role="status">
            {tried && problem}
          </p>
          <Button
            type="submit"
            form="stimmzettel"
            variant="primary"
            wide
            aria-disabled={problem !== null}
          >
            Prüfen
          </Button>
        </>
      }
    >
      <form
        id="stimmzettel"
        className={styles.form}
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault()
          check()
        }}
      >
        <SuspectPicker
          candidates={state.players.filter((other) => other.id !== player.id)}
          limit={k}
          selected={draft.suspects}
          onChange={(suspects) => onDraft({ ...draft, suspects })}
        />
        <AnswerField
          isImpostor={isImpostor}
          text={draft.text}
          pass={draft.pass}
          onText={(text) => onDraft({ ...draft, text })}
          onPass={(pass) => onDraft({ ...draft, pass })}
        />
      </form>
    </Screen>
  )
}

function SuspectPicker({
  candidates,
  limit,
  selected,
  onChange,
}: {
  candidates: Player[]
  limit: number
  selected: PlayerId[]
  onChange: (ids: PlayerId[]) => void
}) {
  const [query, setQuery] = useState('')
  const [full, setFull] = useState(false)
  const searchable = candidates.length + 1 >= SEARCH_FROM
  const needle = nameKey(query)
  const visible = needle
    ? candidates.filter((player) => nameKey(player.name).includes(needle))
    : candidates

  const toggle = (id: PlayerId) => {
    setFull(false)
    if (selected.includes(id)) onChange(selected.filter((other) => other !== id))
    else if (selected.length < limit) onChange([...selected, id])
    else if (limit === 1) onChange([id])
    else setFull(true)
  }

  return (
    <section className={styles.picker} aria-label="Verdacht">
      <div className={styles.counter}>
        <p className="tabular" role="status">
          <strong>
            {selected.length} von {limit}
          </strong>{' '}
          gewählt
          {full && <span> · Löse zuerst eine Auswahl</span>}
        </p>
        {searchable && selected.length > 0 && (
          <ul className={styles.chips} aria-label="Ausgewählt">
            {selected.map((id) => {
              const player = candidates.find((candidate) => candidate.id === id)!
              return (
                <li key={id}>
                  <button type="button" onClick={() => toggle(id)}>
                    <span className="name">{player.name}</span>
                    <X size={18} aria-hidden="true" />
                    <span className="visually-hidden">entfernen</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {searchable && (
        <div className={styles.search}>
          <Search size={20} aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault()
            }}
            aria-label="Namen suchen"
            placeholder="Namen suchen"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          {query && (
            <IconButton label="Suche leeren" onClick={() => setQuery('')}>
              <X size={20} aria-hidden="true" />
            </IconButton>
          )}
        </div>
      )}
      <ul className={styles.tiles}>
        {visible.map((player) => {
          const active = selected.includes(player.id)
          return (
            <li key={player.id}>
              <button
                type="button"
                className={styles.tile}
                aria-pressed={active}
                onClick={() => toggle(player.id)}
              >
                <span className={styles.box} aria-hidden="true">
                  {active && <Check size={18} strokeWidth={3.5} />}
                </span>
                <span className="name">{player.name}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {visible.length === 0 && <p>Niemand heißt so ähnlich.</p>}
    </section>
  )
}

function AnswerField({
  isImpostor,
  text,
  pass,
  onText,
  onPass,
}: {
  isImpostor: boolean
  text: string
  pass: boolean
  onText: (text: string) => void
  onPass: (pass: boolean) => void
}) {
  const id = useId()
  return (
    <section className={styles.answer}>
      <label htmlFor={id}>
        <strong>{isImpostor ? 'Deine Lösung' : 'Dein Tarnwort'}</strong>
        <span>
          {isImpostor
            ? 'Welches Wort ist gesucht? Hier tippen alle, du fällst also nicht auf.'
            : 'Schreib irgendein Wort, das passt. So merkt niemand, wer gerade rät.'}
        </span>
      </label>
      <input
        id={id}
        type="text"
        name="notiz"
        value={text}
        disabled={pass}
        onChange={(event) => onText(event.target.value)}
        enterKeyHint="done"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
      />
      <button
        type="button"
        className={styles.pass}
        aria-pressed={pass}
        onClick={() => onPass(!pass)}
      >
        <span className={styles.box} aria-hidden="true">
          {pass && <Check size={18} strokeWidth={3.5} />}
        </span>
        Ich passe
      </button>
    </section>
  )
}
