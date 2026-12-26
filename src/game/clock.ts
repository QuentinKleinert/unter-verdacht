import type { Clock } from './types.ts'

export const MIN_TIMER_SECONDS = 15
export const MAX_TIMER_SECONDS = 59 * 60 + 59
export const EXTENSION_MS = 30_000

export function idleClock(seconds: number): Clock {
  return { status: 'idle', remainingMs: seconds * 1000 }
}

export function remainingMs(clock: Clock, now: number): number {
  switch (clock.status) {
    case 'running':
      return Math.max(0, clock.deadlineMs - now)
    case 'expired':
      return 0
    default:
      return clock.remainingMs
  }
}

/** Startet eine wartende Uhr und setzt eine pausierte Uhr fort. */
export function runClock(clock: Clock, now: number): Clock {
  if (clock.status !== 'idle' && clock.status !== 'paused') return clock
  return { status: 'running', deadlineMs: now + clock.remainingMs }
}

export function pauseClock(clock: Clock, now: number): Clock {
  if (clock.status !== 'running') return clock
  const rest = remainingMs(clock, now)
  return rest === 0 ? { status: 'expired' } : { status: 'paused', remainingMs: rest }
}

/** Genau ein Übergang bei null. Weitere Aufrufe liefern dasselbe Objekt zurück. */
export function expireClock(clock: Clock, now: number): Clock {
  if (clock.status !== 'running' || remainingMs(clock, now) > 0) return clock
  return { status: 'expired' }
}

export function extendClock(clock: Clock, now: number): Clock {
  if (clock.status !== 'expired') return clock
  return { status: 'running', deadlineMs: now + EXTENSION_MS }
}

export function displaySeconds(clock: Clock, now: number): number {
  return Math.ceil(remainingMs(clock, now) / 1000)
}

export function formatSeconds(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function isValidTimer(seconds: number): boolean {
  return Number.isInteger(seconds) && seconds >= MIN_TIMER_SECONDS && seconds <= MAX_TIMER_SECONDS
}
