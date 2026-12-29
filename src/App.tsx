import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ConfirmDialog, Dialog } from './components/Dialog.tsx'
import { Button, IconButton } from './components/ui.tsx'
import { X } from 'lucide-react'
import { GameContext, type Game, type RoundStart } from './game-context.ts'
import { createId, drawRound } from './game/draw.ts'
import { createInitialState, reducer } from './game/reducer.ts'
import type { GameState } from './game/types.ts'
import { CardsSolution, PlayAtTable } from './screens/Cards.tsx'
import { DealCard } from './screens/Deal.tsx'
import { Lobby } from './screens/Lobby.tsx'
import { MenuDialog } from './screens/MenuDialog.tsx'
import { BetweenRounds, Final, RoundResultScreen, RoundVoided } from './screens/Results.tsx'
import { Reveal, RevealReady } from './screens/Reveal.tsx'
import { RulesDialog, RulesIntro } from './screens/Rules.tsx'
import { CategorySheet } from './screens/SettingSheets.tsx'
import { Discuss, TableReady, Talk } from './screens/Table.tsx'
import { emptyDraft, type VoteDraft } from './screens/draft.ts'
import { BallotGate, VotePrivate } from './screens/Vote.tsx'
import type { SafeStorage } from './storage/browser.ts'
import { defaultPrefs, DEVICE_KEY, savePrefs, type DevicePrefs } from './storage/device.ts'
import { SESSION_KEY, serializeSession } from './storage/session.ts'
import styles from './App.module.css'

export type Boot = {
  state: GameState
  prefs: DevicePrefs
  restoreFailed: boolean
  storageWorks: boolean
  session: SafeStorage
  device: SafeStorage
}

const pristine = serializeSession(createInitialState())

export function App({ boot }: { boot: Boot }) {
  const [state, dispatch] = useReducer(reducer, boot.state)
  const [prefs, setPrefsState] = useState(boot.prefs)
  const [restoreFailed, setRestoreFailed] = useState(boot.restoreFailed)
  const [storageNotice, setStorageNotice] = useState(!boot.storageWorks)
  const [introOpen, setIntroOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [exhausted, setExhausted] = useState<RoundStart | null>(null)
  const [draft, setDraft] = useState<VoteDraft | null>(null)
  const [left, setLeft] = useState(false)
  const written = useRef<string | null>(null)
  const { phase, players, round } = state

  // Ein Schnappschuss je Zustandswechsel. Private Phasen werden dabei zur Übergabe.
  useEffect(() => {
    const snapshot = serializeSession(state)
    if (snapshot === written.current) return
    written.current = snapshot
    if (snapshot === pristine) boot.session.remove(SESSION_KEY)
    else boot.session.write(SESSION_KEY, snapshot)
  }, [state, boot.session])

  // Beim Wechsel in den Hintergrund sofort sperren, noch bevor der Browser die Seite einfriert.
  useEffect(() => {
    const lock = () => flushSync(() => dispatch({ type: 'LOCK_PRIVATE' }))
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') lock()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', lock)
    window.addEventListener('pageshow', onPageShow)
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) lock()
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', lock)
      window.removeEventListener('pageshow', onPageShow)
    }
  }, [])

  const setPrefs = useCallback(
    (next: DevicePrefs) => {
      setPrefsState(next)
      savePrefs(boot.device, next)
    },
    [boot.device],
  )

  const deal = useCallback(
    (kind: RoundStart, from: GameState) => {
      const context = kind === 'NEXT_ROUND' ? from : { ...from, results: [] }
      const outcome = drawRound(context, createId('r'), () => Math.random())
      if (!outcome.ok) {
        setExhausted(kind)
        return
      }
      setDraft(null)
      dispatch({ type: kind, deal: outcome.deal })
      if (kind === 'START' && prefs.rememberNames) {
        setPrefs({ ...prefs, names: from.players.map((player) => player.name) })
      }
    },
    [prefs, setPrefs],
  )

  const game = useMemo<Game>(
    () => ({
      state,
      dispatch,
      startRound: (kind) => deal(kind, state),
      prefs,
      setPrefs,
      openRules: () => {
        dispatch({ type: 'RULES_SEEN' })
        setRulesOpen(true)
      },
    }),
    [state, deal, prefs, setPrefs],
  )

  const begin = () => {
    setRestoreFailed(false)
    setLeft(true)
    if (state.rulesSeen) deal('START', state)
    else setIntroOpen(true)
  }

  const eraseData = () => {
    boot.session.remove(SESSION_KEY)
    boot.device.remove(DEVICE_KEY)
    setPrefsState(defaultPrefs)
    setDraft(null)
    dispatch({ type: 'RESTORE', state: createInitialState() })
  }

  const openMenu = () => setMenuOpen(true)
  const player = 'index' in phase ? players[phase.index]! : null
  const roundId = round?.deal.roundId ?? ''

  const screen = () => {
    switch (phase.name) {
      case 'LOBBY':
        return introOpen ? (
          <RulesIntro
            onContinue={() => {
              dispatch({ type: 'RULES_SEEN' })
              setIntroOpen(false)
              deal('START', state)
            }}
            onBack={() => {
              dispatch({ type: 'RULES_SEEN' })
              setIntroOpen(false)
            }}
          />
        ) : (
          <Lobby
            onStart={begin}
            onEraseData={eraseData}
            restoreFailed={restoreFailed}
            returning={left}
          />
        )
      case 'DEAL_GATE':
      case 'DEAL_PRIVATE':
        return (
          <DealCard
            key={`${roundId}:${player!.id}`}
            player={player!}
            position={phase.index + 1}
            total={players.length}
            onMenu={openMenu}
          />
        )
      case 'TABLE_READY':
        return <TableReady onMenu={openMenu} />
      case 'TALK':
        return <Talk onMenu={openMenu} />
      case 'DISCUSS':
        return <Discuss onMenu={openMenu} />
      case 'VOTE_GATE':
        return (
          <BallotGate
            player={player!}
            position={phase.index + 1}
            total={players.length}
            onMenu={openMenu}
            onBack={
              phase.index === 0
                ? () => {
                    setDraft(null)
                    dispatch({ type: 'STEP_BACK', roundId })
                  }
                : undefined
            }
          />
        )
      case 'VOTE_PRIVATE': {
        const own =
          draft?.roundId === roundId && draft.voterId === player!.id
            ? draft
            : emptyDraft(roundId, player!.id)
        return <VotePrivate key={player!.id} player={player!} draft={own} onDraft={setDraft} />
      }
      case 'REVEAL_READY':
        return <RevealReady onMenu={openMenu} />
      case 'REVEAL':
        return <Reveal onMenu={openMenu} />
      case 'ROUND_RESULT':
        return <RoundResultScreen />
      case 'PLAY':
        return <PlayAtTable onMenu={openMenu} />
      case 'SOLUTION':
        return <CardsSolution stage={phase.stage} onMenu={openMenu} />
      case 'BETWEEN_ROUNDS':
        return <BetweenRounds />
      case 'ROUND_VOIDED':
        return <RoundVoided />
      case 'FINAL':
        return <Final />
    }
  }

  return (
    <GameContext value={game}>
      {storageNotice && (
        <div className={styles.banner} role="status">
          <p>Der Browser speichert hier nichts. Neuladen kann diese Partie beenden.</p>
          <IconButton label="Hinweis schließen" onClick={() => setStorageNotice(false)}>
            <X size={20} aria-hidden="true" />
          </IconButton>
        </div>
      )}
      {screen()}
      {menuOpen && round && <MenuDialog onClose={() => setMenuOpen(false)} />}
      {rulesOpen && <RulesDialog onClose={() => setRulesOpen(false)} />}
      {exhausted && (
        <ExhaustedDialog
          state={state}
          onClose={() => setExhausted(null)}
          onWiden={(categoryIds) => dispatch({ type: 'UPDATE_SETTINGS', patch: { categoryIds } })}
          onReshuffle={() => {
            const kind = exhausted
            setExhausted(null)
            dispatch({ type: 'RESHUFFLE_WORDS' })
            deal(kind, reducer(state, { type: 'RESHUFFLE_WORDS' }))
          }}
        />
      )}
    </GameContext>
  )
}

function ExhaustedDialog({
  state,
  onClose,
  onWiden,
  onReshuffle,
}: {
  state: GameState
  onClose: () => void
  onWiden: (categoryIds: string[]) => void
  onReshuffle: () => void
}) {
  const [mode, setMode] = useState<'ask' | 'widen' | 'reshuffle'>('ask')
  if (mode === 'widen') {
    return <CategorySheet value={state.settings.categoryIds} onClose={onClose} onApply={onWiden} />
  }
  if (mode === 'reshuffle') {
    return (
      <ConfirmDialog
        title="Auswahl neu mischen?"
        confirmLabel="Neu mischen und starten"
        cancelLabel="Abbrechen"
        onCancel={onClose}
        onConfirm={onReshuffle}
      >
        <p>Die Wörter der gewählten Kategorien können dann noch einmal vorkommen.</p>
      </ConfirmDialog>
    )
  }
  return (
    <Dialog
      title="Ihr habt alle Wörter dieser Auswahl gespielt"
      onClose={onClose}
      size="small"
      footer={
        <>
          <Button variant="primary" wide onClick={() => setMode('widen')}>
            Kategorien erweitern
          </Button>
          <Button wide onClick={() => setMode('reshuffle')}>
            Auswahl neu mischen
          </Button>
        </>
      }
    >
      <p>Nehmt weitere Kategorien dazu oder mischt die gespielten Wörter wieder unter.</p>
    </Dialog>
  )
}
