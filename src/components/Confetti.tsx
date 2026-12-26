import type { CSSProperties } from 'react'
import styles from './Confetti.module.css'

const COLORS = ['var(--paper)', 'var(--grip)', 'var(--mint)', 'var(--coral)']
const SHAPES = ['0 8%,100% 0,88% 100%,10% 90%', '12% 0,92% 14%,100% 88%,0 100%', '0 0,100% 30%,40% 100%']

// Feste, gleichmäßig verteilte Muster statt Zufall beim Rendern.
const scraps = Array.from({ length: 42 }, (_, i) => {
  const spread = (i * 0.618034) % 1
  const second = (i * 0.414214) % 1
  return {
    '--x': `${(spread * 100).toFixed(1)}%`,
    '--drift': `${(second * 140 - 70).toFixed(0)}px`,
    '--spin': `${(second * 900 - 450).toFixed(0)}deg`,
    '--delay': `${(((i * 0.271) % 1) * 700).toFixed(0)}ms`,
    '--time': `${(1900 + spread * 1100).toFixed(0)}ms`,
    '--size': `${(10 + second * 12).toFixed(0)}px`,
    background: COLORS[i % COLORS.length],
    clipPath: `polygon(${SHAPES[i % SHAPES.length]})`,
  } as CSSProperties
})

/** Papierschnipsel fürs Finale. Bei reduzierter Bewegung bleiben sie weg. */
export function Confetti() {
  return (
    <div className={styles.confetti} aria-hidden="true">
      {scraps.map((style, i) => (
        <i key={i} style={style} />
      ))}
    </div>
  )
}
