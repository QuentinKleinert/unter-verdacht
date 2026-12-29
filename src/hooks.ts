import { useCallback, useEffect, useState } from 'react'

export const STEP_LOCK_MS = 380

/** Kurze Sperre nach jedem Schrittwechsel, damit ein Doppeltap niemanden überspringt. */
export function useStepLock(step: string, duration = STEP_LOCK_MS): boolean {
  const [readyStep, setReadyStep] = useState<string | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => setReadyStep(step), duration)
    return () => clearTimeout(timer)
  }, [step, duration])
  return readyStep !== step
}

/** Anzeige-Takt für die Uhr. Die Frist im Spielzustand bleibt die einzige Zeitquelle. */
export function useNow(active: boolean): [number, () => number] {
  const [now, setNow] = useState(() => Date.now())
  const refresh = useCallback(() => {
    const value = Date.now()
    setNow(value)
    return value
  }, [])
  useEffect(() => {
    if (!active) return
    const timer = setInterval(refresh, 200)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [active, refresh])
  return [now, refresh]
}
