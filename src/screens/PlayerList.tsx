import { ArrowDown, ArrowDownUp, ArrowUp, Check, GripVertical, ListPlus, Plus, Undo2, X } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { ConfirmDialog, Dialog } from '../components/Dialog.tsx'
import { cx } from '../cx.ts'
import { Button, IconButton } from '../components/ui.tsx'
import { useGame } from '../game-context.ts'
import { createId } from '../game/draw.ts'
import { checkName, cleanName, explainNameProblem, initials, movePlayer, parseNames } from '../game/names.ts'
import type { Player } from '../game/types.ts'
import styles from './PlayerList.module.css'

const UNDO_MS = 7000

const createPlayer = (name: string): Player => ({ id: createId('p'), name: cleanName(name) })

/** Bei Eingabemethoden wie Pinyin gehört Enter noch zur Zeicheneingabe. */
const isComposing = (event: KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229

export function PlayerList({
  pending,
  onPending,
}: {
  /** Noch nicht übernommener Text im Eingabefeld. */
  pending: string
  onPending: (text: string) => void
}) {
  const { state, dispatch, prefs } = useGame()
  const { players } = state
  const [problem, setProblem] = useState<string | null>(null)
  const [bulk, setBulk] = useState<string | null>(null)
  const [sorting, setSorting] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [removed, setRemoved] = useState<{ player: Player; index: number } | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const setPlayers = (next: Player[]) => dispatch({ type: 'SET_PLAYERS', players: next })
  const names = players.map((player) => player.name)

  useEffect(() => {
    if (!removed) return
    const timer = setTimeout(() => setRemoved(null), UNDO_MS)
    return () => clearTimeout(timer)
  }, [removed])

  const add = (): boolean => {
    if (cleanName(pending) === '') return false
    const issue = checkName(pending, names)
    if (issue) {
      setProblem(explainNameProblem(issue, pending))
      return false
    }
    setPlayers([...players, createPlayer(pending)])
    onPending('')
    setProblem(null)
    return true
  }

  const remove = (player: Player) => {
    setRemoved({ player, index: players.indexOf(player) })
    setPlayers(players.filter((other) => other.id !== player.id))
  }

  const restore = () => {
    if (!removed) return
    if (checkName(removed.player.name, names) === null) {
      const next = [...players]
      next.splice(Math.min(removed.index, next.length), 0, removed.player)
      setPlayers(next)
    }
    setRemoved(null)
  }

  const rename = (player: Player, name: string): string | null => {
    const others = players.filter((other) => other.id !== player.id).map((other) => other.name)
    const issue = checkName(name, others)
    if (issue) return explainNameProblem(issue, name)
    setPlayers(players.map((other) => (other.id === player.id ? { ...other, name: cleanName(name) } : other)))
    return null
  }

  return (
    <section className={cx(styles.sheet, 'on-paper')} aria-labelledby="gruppe">
      <header className={styles.header}>
        <h1 id="gruppe" tabIndex={-1}>
          Wer sitzt am Tisch?
        </h1>
        <p className={cx(styles.count, 'tabular')} aria-live="polite">
          <strong>{players.length}</strong> {players.length === 1 ? 'Person' : 'Personen'}
        </p>
      </header>
      <p className={styles.help}>In Sitzreihenfolge. Oben bekommt das Gerät zuerst.</p>

      {players.length > 0 && (
        <SeatList
          players={players}
          sorting={sorting}
          onMove={(from, to) => setPlayers(movePlayer(players, from, to))}
          onRemove={remove}
          onRename={rename}
        />
      )}

      <div className={styles.add}>
        <input
          ref={input}
          type="text"
          value={pending}
          aria-label="Neuer Name"
          placeholder={players.length === 0 ? 'Erster Name' : 'Nächster Name'}
          aria-invalid={problem !== null}
          aria-describedby="name-hinweis"
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          spellCheck={false}
          onChange={(event) => {
            onPending(event.target.value)
            setProblem(null)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || isComposing(event)) return
            event.preventDefault()
            add()
          }}
          onPaste={(event) => {
            const text = event.clipboardData.getData('text')
            if (!/[\n,;]/u.test(text.trim())) return
            event.preventDefault()
            setBulk(text)
          }}
        />
        <IconButton
          label="Name hinzufügen"
          className={styles.addButton}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            add()
            input.current?.focus()
          }}
        >
          <Plus size={26} strokeWidth={3} aria-hidden="true" />
        </IconButton>
      </div>
      <p id="name-hinweis" className={styles.problem} role="status">
        {problem}
      </p>

      {removed && (
        <div className={styles.undo} role="status">
          <span className="name">{removed.player.name} entfernt</span>
          <Button variant="quiet" icon={<Undo2 size={18} aria-hidden="true" />} onClick={restore}>
            Rückgängig
          </Button>
        </div>
      )}

      <div className={styles.tools}>
        <Button icon={<ListPlus size={20} aria-hidden="true" />} onClick={() => setBulk('')}>
          Mehrere einfügen
        </Button>
        {players.length > 1 && (
          <Button
            icon={
              sorting ? (
                <Check size={20} aria-hidden="true" />
              ) : (
                <ArrowDownUp size={20} aria-hidden="true" />
              )
            }
            aria-pressed={sorting}
            onClick={() => setSorting(!sorting)}
          >
            {sorting ? 'Fertig sortiert' : 'Sitze tauschen'}
          </Button>
        )}
        {players.length === 0 && prefs.names.length > 0 && (
          <Button onClick={() => setPlayers(prefs.names.map(createPlayer))}>
            Letzte Gruppe übernehmen
          </Button>
        )}
        {players.length > 1 && (
          <Button variant="quiet" onClick={() => setClearing(true)}>
            Liste leeren
          </Button>
        )}
      </div>

      {bulk !== null && (
        <BulkDialog
          initial={bulk}
          taken={names}
          onClose={() => setBulk(null)}
          onApply={(added) => {
            setPlayers([...players, ...added.map(createPlayer)])
            setBulk(null)
          }}
        />
      )}
      {clearing && (
        <ConfirmDialog
          title="Alle Namen entfernen?"
          confirmLabel="Liste leeren"
          cancelLabel="Behalten"
          onCancel={() => setClearing(false)}
          onConfirm={() => {
            setPlayers([])
            setRemoved(null)
            setSorting(false)
            setClearing(false)
          }}
        >
          <p>Die {players.length} Namen verschwinden aus der Liste.</p>
        </ConfirmDialog>
      )}
    </section>
  )
}

type DragState = {
  from: number
  to: number
  offset: number
  height: number
  middles: number[]
  startY: number
  pointerId: number
}

function SeatList({
  players,
  sorting,
  onMove,
  onRemove,
  onRename,
}: {
  players: Player[]
  sorting: boolean
  onMove: (from: number, to: number) => void
  onRemove: (player: Player) => void
  onRename: (player: Player, name: string) => string | null
}) {
  const list = useRef<HTMLOListElement>(null)
  const [drag, setDrag] = useState<DragState | null>(null)

  const start = (event: ReactPointerEvent<HTMLButtonElement>, from: number) => {
    if (drag || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const boxes = [...list.current!.children].map((row) => row.getBoundingClientRect())
    setDrag({
      from,
      to: from,
      offset: 0,
      height: boxes[from]!.height,
      middles: boxes.map((box) => box.top + window.scrollY + box.height / 2),
      startY: event.pageY,
      pointerId: event.pointerId,
    })
  }

  const move = (event: ReactPointerEvent) => {
    if (!drag || event.pointerId !== drag.pointerId) return
    // Am Rand langsam mitscrollen, damit auch lange Listen sortierbar sind.
    if (event.clientY < 72) window.scrollBy(0, -10)
    else if (event.clientY > window.innerHeight - 140) window.scrollBy(0, 10)
    const offset = event.pageY - drag.startY
    const middle = drag.middles[drag.from]! + offset
    const to = drag.middles.filter((other, i) => i !== drag.from && other < middle).length
    setDrag({ ...drag, offset, to })
  }

  const end = (event: ReactPointerEvent, commit: boolean) => {
    if (!drag || event.pointerId !== drag.pointerId) return
    setDrag(null)
    if (commit && drag.from !== drag.to) onMove(drag.from, drag.to)
  }

  const shiftOf = (i: number): number => {
    if (!drag) return 0
    if (i === drag.from) return drag.offset
    if (i > drag.from && i <= drag.to) return -drag.height
    if (i < drag.from && i >= drag.to) return drag.height
    return 0
  }

  return (
    <ol ref={list} className={styles.list} data-dragging={drag !== null || undefined}>
      {players.map((player, i) => (
        <li
          key={player.id}
          data-held={drag?.from === i || undefined}
          style={drag ? { transform: `translateY(${shiftOf(i)}px)` } : undefined}
        >
          <button
            type="button"
            className={styles.grip}
            aria-label={`${player.name} verschieben, Sitz ${i + 1}. Pfeiltasten hoch und runter.`}
            onPointerDown={(event) => start(event, i)}
            onPointerMove={move}
            onPointerUp={(event) => end(event, true)}
            onPointerCancel={(event) => end(event, false)}
            onKeyDown={(event) => {
              const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
              if (step === 0) return
              event.preventDefault()
              onMove(i, i + step)
            }}
          >
            <GripVertical size={22} aria-hidden="true" />
          </button>
          <span className={styles.seat} aria-hidden="true">
            <span>{initials(player.name)}</span>
            <small className="tabular">{i + 1}</small>
          </span>
          <NameField player={player} onRename={onRename} />
          {sorting ? (
            <>
              <IconButton
                label={`${player.name} nach oben`}
                disabled={i === 0}
                onClick={() => onMove(i, i - 1)}
              >
                <ArrowUp size={22} aria-hidden="true" />
              </IconButton>
              <IconButton
                label={`${player.name} nach unten`}
                disabled={i === players.length - 1}
                onClick={() => onMove(i, i + 1)}
              >
                <ArrowDown size={22} aria-hidden="true" />
              </IconButton>
            </>
          ) : (
            <IconButton label={`${player.name} entfernen`} onClick={() => onRemove(player)}>
              <X size={22} aria-hidden="true" />
            </IconButton>
          )}
        </li>
      ))}
    </ol>
  )
}

function NameField({
  player,
  onRename,
}: {
  player: Player
  onRename: (player: Player, name: string) => string | null
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft !== player.name) setProblem(onRename(player, draft))
    setDraft(null)
  }
  return (
    <span className={styles.name}>
      {/* Lange Namen brechen um, statt abgeschnitten zu werden. */}
      <span className={styles.grow} data-text={draft ?? player.name}>
        <textarea
        rows={1}
        aria-label={`Name von ${player.name} ändern`}
        value={draft ?? player.name}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        onChange={(event) => {
          setDraft(event.target.value)
          setProblem(null)
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (isComposing(event)) return
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          }
          if (event.key === 'Escape') {
            setDraft(null)
            setProblem(null)
          }
        }}
        />
      </span>
      {problem && <small role="status">{problem}</small>}
    </span>
  )
}

function BulkDialog({
  initial,
  taken,
  onClose,
  onApply,
}: {
  initial: string
  taken: string[]
  onClose: () => void
  onApply: (names: string[]) => void
}) {
  const [text, setText] = useState(initial)
  const parsed = parseNames(text, taken)
  const valid = parsed.filter((entry) => entry.problem === null).map((entry) => entry.name)
  return (
    <Dialog
      title="Mehrere einfügen"
      onClose={onClose}
      footer={
        <Button variant="primary" wide disabled={valid.length === 0} onClick={() => onApply(valid)}>
          {valid.length === 1 ? '1 Name' : `${valid.length} Namen`} übernehmen
        </Button>
      }
    >
      <div className={styles.bulk}>
        <label>
          <span>Ein Name pro Zeile oder mit Kommas getrennt</span>
          <textarea
            rows={5}
            value={text}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        {parsed.length > 0 && (
          <ul aria-label="Vorschau">
            {parsed.map((entry, i) => (
              <li key={i} data-problem={entry.problem ?? undefined}>
                {entry.problem ? <X size={18} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}
                <span className="name">{entry.name}</span>
                {entry.problem === 'duplicate' && <em>doppelt</em>}
                {entry.problem === 'tooLong' && <em>zu lang</em>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  )
}
