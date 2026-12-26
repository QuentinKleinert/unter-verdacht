import { useLayoutEffect, useRef } from 'react'
import styles from './FitText.module.css'

/** Wie in FitText.module.css. */
const LINE_HEIGHT = 1.08

/**
 * Verkleinert die Schrift, bis das längste Wort in eine Zeile und der ganze Text
 * in die erlaubte Zeilenzahl passt.
 * Erst wenn die kleinste Größe nicht reicht, darf der Browser sinnvoll trennen.
 */
export function FitText({
  children,
  max = 64,
  min = 32,
  lines = 6,
  as: Tag = 'p',
}: {
  children: string
  max?: number
  min?: number
  lines?: number
  as?: 'p' | 'span' | 'h2'
}) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const fit = () => {
      // Kleine Karten begrenzen die Größe per CSS.
      const cap = Number.parseFloat(getComputedStyle(element).getPropertyValue('--fit-max'))
      let size = Math.min(max, cap || max)
      element.style.hyphens = 'manual'
      element.style.overflowWrap = 'normal'
      element.style.fontSize = `${size}px`
      // Die halbe Zeile Spielraum fängt Unterlängen ab, die Chromium anders als Safari mitzählt.
      const tooBig = () =>
        element.scrollWidth > element.clientWidth ||
        element.scrollHeight > size * LINE_HEIGHT * (lines + 0.5)
      while (size > min && tooBig()) {
        size -= 2
        element.style.fontSize = `${size}px`
      }
      if (element.scrollWidth > element.clientWidth) {
        element.style.hyphens = 'auto'
        element.style.overflowWrap = 'anywhere'
      }
    }
    fit()
    // Im nächsten Bild anpassen, sonst löst die neue Höhe dieselbe Beobachtung noch einmal aus.
    let frame = 0
    const later = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fit)
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(later)
    observer?.observe(element.parentElement ?? element)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
    }
  }, [children, max, min, lines])
  return (
    <Tag ref={ref as never} lang="de" className={styles.fit}>
      {children}
    </Tag>
  )
}
