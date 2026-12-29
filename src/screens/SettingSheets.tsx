import { Check, Search, X } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '../components/Dialog.tsx'
import { Button, ChoiceList, IconButton, Notice, Stepper, type Choice } from '../components/ui.tsx'
import { allCategoryIds, categories, countWords, familyCategoryIds, sameSelection } from '../data/catalog.ts'
import { isValidTimer } from '../game/clock.ts'
import { nameKey } from '../game/names.ts'
import { hintLabels, isValidRoundLimit, MAX_LAPS, MAX_ROUNDS } from '../game/setup.ts'
import type { HintMode, Settings, TalkMode } from '../game/types.ts'
import styles from './SettingSheets.module.css'

type SheetProps<T> = { value: T; onClose: () => void; onApply: (value: T) => void }

function ApplyButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children?: string }) {
  return (
    <Button variant="primary" wide onClick={onClick} disabled={disabled}>
      {children ?? 'Übernehmen'}
    </Button>
  )
}

const hintChoices: Choice<HintMode>[] = (
  ['wordWithStarter', 'word', 'sentence', 'starterOnly', 'none'] as const
).map((value) => ({ value, ...hintLabels[value] }))

export function HintSheet({ value, onClose, onApply }: SheetProps<HintMode>) {
  const [draft, setDraft] = useState(value)
  const apply = () => {
    onApply(draft)
    onClose()
  }
  return (
    <Dialog title="Tipps für Impostoren" onClose={onClose} footer={<ApplyButton onClick={apply} />}>
      <ChoiceList legend="Tipps" choices={hintChoices} value={draft} onChange={setDraft} />
    </Dialog>
  )
}

const talkChoices: Choice<TalkMode['kind']>[] = [
  { value: 'laps', label: 'Hinweisrunden', detail: 'Jede Person sagt pro Umlauf genau ein Wort.' },
  { value: 'timer', label: 'Mit Timer', detail: 'So viele Umläufe, wie in die Zeit passen.' },
  { value: 'free', label: 'Frei', detail: 'Ihr entscheidet selbst, wann Schluss ist.' },
  {
    value: 'cards',
    label: 'Nur Karten',
    detail: 'Die App verteilt nur die Rollen. Keine Abstimmung, keine Punkte, kein Timer.',
  },
]

const digits = (value: string) => value.replace(/\D/gu, '').slice(0, 2)

export function TalkSheet({
  value,
  memory,
  between = false,
  onClose,
  onApply,
}: SheetProps<TalkMode> & {
  memory: { count: number; seconds: number }
  /** Zwischen zwei Runden bleibt es bei Spielarten mit Wertung. */
  between?: boolean
}) {
  const [kind, setKind] = useState(value.kind)
  const [count, setCount] = useState(value.kind === 'laps' ? value.count : memory.count)
  const initial = value.kind === 'timer' ? value.seconds : memory.seconds
  const [minutes, setMinutes] = useState(String(Math.floor(initial / 60)).padStart(2, '0'))
  const [seconds, setSeconds] = useState(String(initial % 60).padStart(2, '0'))

  // Eingaben werden geprüft, aber nie stillschweigend gerundet.
  const complete = minutes !== '' && seconds !== ''
  const total = Number(minutes) * 60 + Number(seconds)
  const problem = !complete
    ? 'Trage Minuten und Sekunden ein.'
    : Number(seconds) > 59
      ? 'Sekunden gehen nur von 0 bis 59.'
      : !isValidTimer(total)
        ? 'Möglich sind 00:15 bis 59:59.'
        : null
  const blocked = kind === 'timer' && problem !== null

  const apply = () => {
    onApply(kind === 'laps' ? { kind, count } : kind === 'timer' ? { kind, seconds: total } : { kind })
    onClose()
  }

  return (
    <Dialog
      title="Spielart"
      onClose={onClose}
      footer={<ApplyButton onClick={apply} disabled={blocked} />}
    >
      <ChoiceList
        legend="Spielart"
        choices={between ? talkChoices.filter((choice) => choice.value !== 'cards') : talkChoices}
        value={kind}
        onChange={setKind}
        renderExtra={(selected) => {
          if (selected === 'laps') {
            return <Stepper label="Umläufe" value={count} min={1} max={MAX_LAPS} onChange={setCount} />
          }
          if (selected === 'timer') {
            return (
              <div className={styles.time}>
                <label>
                  <span>Minuten</span>
                  <input
                    inputMode="numeric"
                    value={minutes}
                    aria-invalid={problem !== null}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => setMinutes(digits(event.target.value))}
                  />
                </label>
                <span aria-hidden="true">:</span>
                <label>
                  <span>Sekunden</span>
                  <input
                    inputMode="numeric"
                    value={seconds}
                    aria-invalid={problem !== null}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => setSeconds(digits(event.target.value))}
                  />
                </label>
                <p role="status">{problem}</p>
              </div>
            )
          }
          return null
        }}
      />
    </Dialog>
  )
}

const LENGTHS = ['1', '5', '10', '15'] as const
type LengthChoice = (typeof LENGTHS)[number] | 'custom' | 'endless'

const lengthChoices: Choice<LengthChoice>[] = [
  { value: '1', label: '1 Spielrunde' },
  { value: '5', label: '5 Spielrunden' },
  { value: '10', label: '10 Spielrunden' },
  { value: '15', label: '15 Spielrunden' },
  { value: 'custom', label: 'Andere Anzahl' },
  { value: 'endless', label: 'Endlos', detail: 'Ihr beendet die Partie nach einer Wertung selbst.' },
]

export function LengthSheet({ value, onClose, onApply }: SheetProps<number | null>) {
  const known = LENGTHS.find((option) => Number(option) === value)
  const [choice, setChoice] = useState<LengthChoice>(value === null ? 'endless' : (known ?? 'custom'))
  const [custom, setCustom] = useState(value === null ? '' : String(value))
  const limit = choice === 'endless' ? null : Number(choice === 'custom' ? custom : choice)
  const valid = isValidRoundLimit(limit)
  const apply = () => {
    onApply(limit)
    onClose()
  }
  return (
    <Dialog
      title="Länge der Partie"
      onClose={onClose}
      footer={<ApplyButton onClick={apply} disabled={!valid} />}
    >
      <ChoiceList
        legend="Länge der Partie"
        choices={lengthChoices}
        value={choice}
        onChange={setChoice}
        renderExtra={(selected) =>
          selected === 'custom' ? (
            <div className={styles.time}>
              <label>
                <span>Spielrunden</span>
                <input
                  inputMode="numeric"
                  value={custom}
                  aria-invalid={!valid}
                  onFocus={(event) => event.target.select()}
                  onChange={(event) => setCustom(digits(event.target.value))}
                />
              </label>
              <p role="status">{valid ? '' : `Möglich sind 1 bis ${MAX_ROUNDS}.`}</p>
            </div>
          ) : null
        }
      />
    </Dialog>
  )
}

export function CategorySheet({ value, onClose, onApply }: SheetProps<Settings['categoryIds']>) {
  const [draft, setDraft] = useState<string[]>(value)
  const [query, setQuery] = useState('')
  const needle = nameKey(query)
  const visible = categories.filter((category) => nameKey(category.label).includes(needle))
  const total = countWords(draft)

  const toggle = (id: string) =>
    setDraft((current) =>
      current.includes(id)
        ? current.filter((other) => other !== id)
        : allCategoryIds.filter((other) => other === id || current.includes(other)),
    )

  const quick = [
    { label: 'Familienmix', ids: familyCategoryIds },
    { label: 'Alle', ids: allCategoryIds },
    { label: 'Keine', ids: [] as string[] },
  ]

  return (
    <Dialog
      title="Kategorien"
      onClose={onClose}
      size="tall"
      footer={
        <>
          {draft.length === 1 && (
            <p className={styles.soft}>Bei nur einer Kategorie kennt ihr das Thema ohnehin alle.</p>
          )}
          <ApplyButton
            disabled={total === 0}
            onClick={() => {
              onApply(draft)
              onClose()
            }}
          >
            {total === 0 ? 'Wähle mindestens eine Kategorie' : `${total} Begriffe übernehmen`}
          </ApplyButton>
        </>
      }
    >
      <div className={styles.tools}>
        <div className={styles.quick} role="group" aria-label="Schnellauswahl">
          {quick.map(({ label, ids }) => (
            <button
              key={label}
              type="button"
              aria-pressed={sameSelection(ids, draft)}
              onClick={() => setDraft([...ids])}
            >
              {label}
            </button>
          ))}
        </div>
        <div className={styles.search}>
          <Search size={20} aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Kategorie suchen"
            placeholder="Kategorie suchen"
            autoComplete="off"
          />
          {query && (
            <IconButton label="Suche leeren" onClick={() => setQuery('')}>
              <X size={20} aria-hidden="true" />
            </IconButton>
          )}
        </div>
        <p className={styles.soft} role="status">
          {draft.length} von {categories.length} Kategorien gewählt
        </p>
      </div>
      <ul className={styles.categories}>
        {visible.map((category) => (
          <li key={category.id}>
            <label>
              <input
                type="checkbox"
                checked={draft.includes(category.id)}
                onChange={() => toggle(category.id)}
              />
              <span className={styles.box} aria-hidden="true">
                <Check size={18} strokeWidth={3.5} />
              </span>
              <span className={styles.label}>{category.label}</span>
              <span className={styles.soft}>{category.words.length}</span>
            </label>
          </li>
        ))}
      </ul>
      {visible.length === 0 && <Notice>Keine Kategorie heißt so.</Notice>}
    </Dialog>
  )
}
