import { describe, expect, it } from 'vitest'
import {
  displaySeconds,
  expireClock,
  extendClock,
  formatSeconds,
  idleClock,
  isValidTimer,
  pauseClock,
  remainingMs,
  runClock,
} from '../src/game/clock.ts'

describe('Uhr', () => {
  it.each([
    [15, '00:15'],
    [65, '01:05'],
    [3599, '59:59'],
    [0, '00:00'],
  ])('zeigt %i Sekunden als %s', (seconds, text) => {
    expect(formatSeconds(displaySeconds(idleClock(seconds), 0))).toBe(text)
  })

  it('wechselt nach genau einer Sekunde von 01:00 auf 00:59', () => {
    const clock = runClock(idleClock(60), 1_000)
    const at = (now: number) => formatSeconds(displaySeconds(clock, now))
    expect(at(1_000)).toBe('01:00')
    expect(at(1_999)).toBe('01:00')
    expect(at(2_000)).toBe('00:59')
  })

  it('friert bei Pause ein und setzt mit neuer Frist fort', () => {
    const paused = pauseClock(runClock(idleClock(60), 0), 12_345)
    expect(paused).toEqual({ status: 'paused', remainingMs: 47_655 })
    expect(remainingMs(paused, 999_999)).toBe(47_655)
    expect(runClock(paused, 100_000)).toEqual({ status: 'running', deadlineMs: 147_655 })
  })

  it('läuft genau einmal ab, nie negativ, und lässt sich um 30 Sekunden verlängern', () => {
    const running = runClock(idleClock(15), 0)
    expect(expireClock(running, 14_999)).toBe(running)
    expect(remainingMs(running, 90_000)).toBe(0)
    const expired = expireClock(running, 90_000)
    expect(expired).toEqual({ status: 'expired' })
    expect(expireClock(expired, 90_001)).toBe(expired)
    expect(pauseClock(running, 90_000)).toEqual({ status: 'expired' })
    const extended = extendClock(expired, 100_000)
    expect(displaySeconds(extended, 100_000)).toBe(30)
    expect(extendClock(extended, 100_001)).toBe(extended)
  })

  it('prüft den Einstellbereich 00:15 bis 59:59', () => {
    expect([14, 15, 3599, 3600, 15.5].map(isValidTimer)).toEqual([false, true, true, false, false])
  })
})
