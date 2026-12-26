import { ChevronsUp } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import { revealThreshold, rubberBand } from './gesture.ts'
import styles from './SecretCard.module.css'
import { cx } from '../cx.ts'

type Drag = {
  pointerId: number
  startY: number
  baseLift: number
  threshold: number
  /** Diese Geste hat die Karte geöffnet. */
  opened: boolean
  settleUntil: number
}

/**
 * Karte unter einem Deckel. Der Deckel folgt dem Finger, der geheime Inhalt
 * wird erst jenseits der Schwelle eingehängt und beim Loslassen sofort entfernt.
 */
export function SecretCard({
  open,
  label,
  grip,
  onOpen,
  onClose,
  renderSecret,
}: {
  open: boolean
  /** Steht auf dem Deckel. Darf nie etwas Geheimes enthalten. */
  label: ReactNode
  /** Kurzes Wort auf der Griffkante. */
  grip: string
  onOpen: () => void
  onClose: () => void
  renderSecret: () => ReactNode
}) {
  const card = useRef<HTMLDivElement>(null)
  const lid = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)

  const place = useCallback((lift: number | null, transition = 'none') => {
    const style = lid.current?.style
    if (!style) return
    if (lift === null) {
      style.removeProperty('transform')
      style.removeProperty('transition')
    } else {
      style.transition = transition
      style.transform = `translateY(${-lift}px)`
    }
  }, [])

  /** Darf beliebig oft ausgelöst werden: pointerup, cancel, blur, Drehen, Escape … */
  const shut = useCallback(() => {
    drag.current = null
    // Erst verschwindet der Inhalt, danach gleitet die leere Hülle zurück.
    flushSync(onClose)
    place(null)
  }, [onClose, place])

  // Wurde die Karte von außen geschlossen, endet auch die laufende Geste.
  useEffect(() => {
    if (!open && drag.current?.opened) {
      drag.current = null
      place(null)
    }
  }, [open, place])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') shut()
    }
    const orientation = window.screen?.orientation
    window.addEventListener('blur', shut)
    window.addEventListener('orientationchange', shut)
    orientation?.addEventListener?.('change', shut)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('blur', shut)
      window.removeEventListener('orientationchange', shut)
      orientation?.removeEventListener?.('change', shut)
      document.removeEventListener('keydown', onKey)
    }
  }, [shut])

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current || open || !event.isPrimary || event.button !== 0) return
    const element = event.currentTarget
    element.setPointerCapture(event.pointerId)
    // Auch ein noch zurückgleitender Deckel lässt sich an Ort und Stelle greifen.
    const live = new DOMMatrixReadOnly(getComputedStyle(element).transform)
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      baseLift: Math.max(0, -live.m42),
      threshold: revealThreshold(card.current?.clientHeight ?? 0),
      opened: false,
      settleUntil: 0,
    }
    place(drag.current.baseLift)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    const raw = current.baseLift + current.startY - event.clientY
    const lift = raw < 0 ? rubberBand(raw) : raw
    if (lift >= current.threshold) {
      if (current.opened) return
      current.opened = true
      place(null)
      flushSync(onOpen)
      return
    }
    if (current.opened) {
      current.opened = false
      current.settleUntil = event.timeStamp + 140
      flushSync(onClose)
    }
    place(lift, event.timeStamp < current.settleUntil ? 'transform 120ms ease-out' : 'none')
  }

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === event.pointerId) shut()
  }

  return (
    <div
      ref={card}
      className={styles.card}
      data-open={open || undefined}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className={cx(styles.paper, 'on-paper')}>
        {open && <div className={styles.secret}>{renderSecret()}</div>}
      </div>
      <div
        ref={lid}
        className={styles.lid}
        data-testid="lid"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
      >
        <HullFace>{label}</HullFace>
        <div className={styles.grip} aria-hidden="true">
          <span className={styles.dots} />
          <span className={styles.pull}>
            <ChevronsUp size={28} strokeWidth={3.25} />
            <span>{grip}</span>
          </span>
          <span className={styles.dots} />
        </div>
      </div>
    </div>
  )
}

function HullFace({ children }: { children: ReactNode }) {
  return (
    <div className={styles.face}>
      <div className={styles.frame} aria-hidden="true" />
      <div className={cx(styles.label, 'on-paper')}>{children}</div>
    </div>
  )
}

/** Geschlossener Umschlag für den Stimmzettel. Ohne Griff, denn er lässt sich nicht ziehen. */
export function Envelope({ children }: { children: ReactNode }) {
  return (
    <div className={styles.card}>
      <div className={cx(styles.lid, styles.still)}>
        <HullFace>{children}</HullFace>
        <div className={styles.flap} aria-hidden="true" />
      </div>
    </div>
  )
}
