import type { CSSProperties, ReactNode } from 'react'
import { initials } from '../game/names.ts'
import type { Player } from '../game/types.ts'
import styles from './SeatRing.module.css'

/** Sitzkreis von oben. Beginnt oben mit der Startperson und läuft im Uhrzeigersinn. */
export function SeatRing({
  players,
  startIndex,
  children,
}: {
  players: Player[]
  startIndex: number
  children: ReactNode
}) {
  const n = players.length
  const size = Math.min(16, 205 / n)
  const radius = 50 - size / 2 - 1
  return (
    <div className={styles.ring} style={{ '--token': size } as CSSProperties}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} className={styles.table} />
        <path d={arc(radius)} className={styles.arrow} />
        <path d="M-3-2.3 0 0-3 2.3" transform={arrowHead(radius)} className={styles.arrow} />
      </svg>
      {players.map((_, offset) => {
        const player = players[(startIndex + offset) % n]!
        const angle = (offset / n) * 2 * Math.PI - Math.PI / 2
        return (
          <span
            key={player.id}
            className={styles.token}
            data-order={offset < 3 ? offset : undefined}
            aria-hidden="true"
            style={{
              left: `${50 + radius * Math.cos(angle)}%`,
              top: `${50 + radius * Math.sin(angle)}%`,
            }}
          >
            {size > 7.5 ? initials(player.name) : ''}
          </span>
        )
      })}
      <div className={styles.center}>{children}</div>
    </div>
  )
}

const START = -1.05
const END = 0.35

function arc(radius: number): string {
  const r = radius * 0.72
  const point = (angle: number) =>
    `${(50 + r * Math.cos(angle)).toFixed(2)} ${(50 + r * Math.sin(angle)).toFixed(2)}`
  return `M${point(START)}A${r} ${r} 0 0 1 ${point(END)}`
}

function arrowHead(radius: number): string {
  const r = radius * 0.72
  const degrees = (END * 180) / Math.PI + 90
  return `translate(${50 + r * Math.cos(END)} ${50 + r * Math.sin(END)}) rotate(${degrees})`
}
