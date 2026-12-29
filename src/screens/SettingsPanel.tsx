import { ChevronDown, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { ConfirmDialog } from '../components/Dialog.tsx'
import { Button, Notice, SettingRow, Stepper, Switch } from '../components/ui.tsx'
import { describeCategories, countWords } from '../data/catalog.ts'
import { useGame } from '../game-context.ts'
import {
  describeLength,
  describeTalk,
  hintLabels,
  matchPreset,
  maxImpostors,
  MIN_PLAYERS,
  presets,
  recommendedImpostors,
} from '../game/setup.ts'
import { isCardsOnly } from '../game/reducer.ts'
import type { Settings } from '../game/types.ts'
import { CategorySheet, HintSheet, LengthSheet, TalkSheet } from './SettingSheets.tsx'
import styles from './SettingsPanel.module.css'

type OpenSheet = 'hints' | 'talk' | 'categories' | 'length' | null

export function SettingsPanel({
  scope,
  onEraseData,
}: {
  scope: 'lobby' | 'between'
  onEraseData?: () => void
}) {
  const { state, dispatch, prefs, setPrefs } = useGame()
  const [sheet, setSheet] = useState<OpenSheet>(null)
  const [erasing, setErasing] = useState(false)
  const { settings, players, talkMemory, adjustment } = state
  const lobby = scope === 'lobby'
  const update = (patch: Partial<Settings>) => dispatch({ type: 'UPDATE_SETTINGS', patch })
  const close = () => setSheet(null)
  const active = matchPreset(settings)
  const cardsOnly = isCardsOnly(settings)
  const people = players.length
  const limit = people < MIN_PLAYERS ? 1 : maxImpostors(people)
  const advice = recommendedImpostors(people)

  const impostorDetail =
    people < MIN_PLAYERS
      ? 'Ab 3 Personen'
      : advice === settings.impostorCount || limit === 1
        ? `Bis zu ${limit} möglich`
        : `Bis zu ${limit}, ${advice} empfohlen`

  return (
    <div className={styles.panel}>
      {lobby && (
        <header className={styles.head}>
          <h2 id="regeln-titel">Regeln</h2>
          <p role="status">
            {active ? presets.find((preset) => preset.id === active)!.label : 'Eigene Regeln'}
          </p>
        </header>
      )}
      {lobby && (
        <div className={styles.presets} role="group" aria-label="Schnellwahl">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active === preset.id}
              onClick={() => update(preset.patch)}
            >
              <strong>{preset.label}</strong>
              {preset.summary.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </button>
          ))}
        </div>
      )}

      <div className={styles.group}>
        {lobby && (
          <Stepper
            label="Impostoren"
            value={settings.impostorCount}
            min={1}
            max={limit}
            detail={impostorDetail}
            onChange={(impostorCount) => update({ impostorCount })}
          />
        )}
        <SettingRow label="Tipps" value={hintLabels[settings.hints].label} onClick={() => setSheet('hints')} />
        <SettingRow label="Spielart" value={describeTalk(settings.talk)} onClick={() => setSheet('talk')} />
        <SettingRow
          label="Kategorien"
          value={
            <>
              {describeCategories(settings.categoryIds)}
              <span className={styles.count}>{countWords(settings.categoryIds)} Begriffe</span>
            </>
          }
          onClick={() => setSheet('categories')}
        />
        {lobby && !cardsOnly && (
          <SettingRow
            label="Länge"
            value={describeLength(settings.roundLimit)}
            onClick={() => setSheet('length')}
          />
        )}
        {!lobby && <RevealCategorySwitch settings={settings} onChange={update} />}
      </div>

      {lobby && adjustment && (
        <Notice
          tone="warning"
          action={
            <Button variant="quiet" onClick={() => dispatch({ type: 'DISMISS_ADJUSTMENT' })}>
              Okay
            </Button>
          }
        >
          Impostoren von {adjustment.from} auf {adjustment.to} gesenkt. Bei {adjustment.people} Personen
          {adjustment.to === 1 ? ' ist höchstens 1 möglich' : ` sind höchstens ${adjustment.to} möglich`}, damit
          die Crew größer bleibt.
        </Notice>
      )}

      {lobby && (
        <details className={styles.more}>
          <summary>
            Weitere Einstellungen <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <div className={styles.group}>
            <RevealCategorySwitch settings={settings} onChange={update} />
            <Switch
              label="Rollen ausgleichen"
              detail={
                settings.draw === 'balanced'
                  ? 'Wer selten Impostor war, wird eher gezogen. Sicher ist niemand.'
                  : 'Aus: Die Rollen werden rein zufällig gezogen.'
              }
              checked={settings.draw === 'balanced'}
              onChange={(on) => update({ draw: on ? 'balanced' : 'random' })}
            />
            {!cardsOnly && (
              <>
                <Switch
                  label="Punkte und Rangliste"
                  detail="Aus zählt nur, welches Team gewinnt."
                  checked={settings.scoring}
                  onChange={(scoring) => update({ scoring })}
                />
                <Switch
                  label="Einzelstimmen zeigen"
                  detail="Nach der Auflösung sehen alle, wer wen verdächtigt hat."
                  checked={settings.publicBallots}
                  onChange={(publicBallots) => update({ publicBallots })}
                />
              </>
            )}
            <Switch
              label="Namen auf diesem Gerät merken"
              checked={prefs.rememberNames}
              onChange={(rememberNames) =>
                setPrefs({
                  ...prefs,
                  rememberNames,
                  names: rememberNames ? players.map((player) => player.name) : [],
                })
              }
            />
            {!cardsOnly && (
              <Switch
                label="Ton"
                detail="Nur ein Signal, wenn die Zeit um ist."
                checked={prefs.sound}
                onChange={(sound) => setPrefs({ ...prefs, sound })}
              />
            )}
          </div>
          <p className={styles.note}>
            Wer das erste Wort sagt, wird jede Runde ausgelost, unabhängig von der Rolle.
          </p>
          <Button
            variant="quiet"
            icon={<Trash2 size={18} aria-hidden="true" />}
            onClick={() => setErasing(true)}
          >
            Gespeicherte Daten löschen
          </Button>
        </details>
      )}

      {sheet === 'hints' && (
        <HintSheet value={settings.hints} onClose={close} onApply={(hints) => update({ hints })} />
      )}
      {sheet === 'talk' && (
        <TalkSheet
          value={settings.talk}
          memory={talkMemory}
          between={!lobby}
          onClose={close}
          onApply={(talk) => update({ talk })}
        />
      )}
      {sheet === 'length' && (
        <LengthSheet
          value={settings.roundLimit}
          onClose={close}
          onApply={(roundLimit) => update({ roundLimit })}
        />
      )}
      {sheet === 'categories' && (
        <CategorySheet
          value={settings.categoryIds}
          onClose={close}
          onApply={(categoryIds) => update({ categoryIds })}
        />
      )}
      {erasing && (
        <ConfirmDialog
          title="Gespeicherte Daten löschen?"
          confirmLabel="Alles löschen"
          cancelLabel="Behalten"
          onCancel={() => setErasing(false)}
          onConfirm={() => {
            setErasing(false)
            onEraseData?.()
          }}
        >
          <p>
            Gelöscht werden die gemerkten Namen, Geräteeinstellungen und der aktuelle Stand dieser App in
            diesem Browser. Andere Seiten sind nicht betroffen.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}

function RevealCategorySwitch({
  settings,
  onChange,
}: {
  settings: Settings
  onChange: (patch: Partial<Settings>) => void
}) {
  return (
    <Switch
      label="Kategorie verraten"
      detail="Alle sehen die Kategorie auf ihrer Karte, auch Impostoren."
      checked={settings.revealCategory}
      onChange={(revealCategory) => onChange({ revealCategory })}
    />
  )
}
