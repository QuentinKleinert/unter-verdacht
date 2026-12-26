import { EllipsisVertical } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { stepKey, useGame } from '../game-context.ts'
import { useStepLock } from '../hooks.ts'
import { ActionLock } from './action-lock.ts'
import { Wordmark } from './Wordmark.tsx'
import styles from './Screen.module.css'
import { cx } from '../cx.ts'
import { IconButton } from './ui.tsx'

// Beim ersten Laden bleibt der Fokus, wo der Browser ihn setzt.
let firstScreen = true

/** Setzt nach einem Wechsel den Fokus auf die neue, öffentliche Überschrift. */
function useHeadingFocus(step: string) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (firstScreen) {
      firstScreen = false
      return
    }
    window.scrollTo(0, 0)
    ref.current?.focus({ preventScroll: true })
  }, [step])
  return ref
}

export function Screen({
  heading,
  headingClass,
  before,
  after,
  children,
  actions,
  topbar,
  width = 'narrow',
  step,
}: {
  heading: ReactNode
  headingClass?: string
  /** Kurze Zeile über der Überschrift. */
  before?: ReactNode
  after?: ReactNode
  children?: ReactNode
  actions?: ReactNode
  topbar?: ReactNode
  width?: 'narrow' | 'wide' | 'card'
  step?: string
}) {
  const { state } = useGame()
  const current = step ?? stepKey(state)
  const ref = useHeadingFocus(current)
  const locked = useStepLock(current)
  return (
    <div className={styles.screen} data-width={width} key={current}>
      {topbar}
      <main className={styles.main}>
        <div className={styles.heading}>
          {before && <p className={styles.before}>{before}</p>}
          <h1 ref={ref} tabIndex={-1} className={cx(styles.title, headingClass)}>
            {heading}
          </h1>
          {after && <div className={styles.after}>{after}</div>}
        </div>
        {children}
      </main>
      {actions && (
        <ActionLock value={locked}>
          <footer className={styles.actions}>{actions}</footer>
        </ActionLock>
      )}
    </div>
  )
}

/** Öffentliche Kopfzeile. Zeigt nie Wort, Tipp, Kategorie oder Rollen. */
export function PublicBar({ children, onMenu }: { children?: ReactNode; onMenu?: () => void }) {
  return (
    <header className={styles.bar}>
      <Wordmark compact />
      <p className={cx(styles.status, 'tabular')}>{children}</p>
      {onMenu && (
        <IconButton label="Menü" onClick={onMenu}>
          <EllipsisVertical size={24} aria-hidden="true" />
        </IconButton>
      )}
    </header>
  )
}

export function PrivateBar({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <header className={styles.bar} data-private>
      <p className={cx(styles.status, 'tabular')}>{children}</p>
      {action}
    </header>
  )
}
