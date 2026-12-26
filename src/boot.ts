import type { Boot } from './App.tsx'
import { createInitialState } from './game/reducer.ts'
import { safeStorage } from './storage/browser.ts'
import { loadPrefs } from './storage/device.ts'
import { loadSession, SESSION_KEY } from './storage/session.ts'

const PROBE_KEY = 'unter-verdacht:probe'

/** Liest einmal vor dem ersten Rendern den gespeicherten Stand. */
export function createBoot(now: number): Boot {
  const session = safeStorage('sessionStorage')
  const device = safeStorage('localStorage')
  const storageWorks = session.write(PROBE_KEY, '1')
  session.remove(PROBE_KEY)

  const outcome = loadSession(session, now)
  if (outcome.status === 'invalid') session.remove(SESSION_KEY)
  return {
    state: outcome.status === 'restored' ? outcome.state : createInitialState(),
    prefs: loadPrefs(device),
    restoreFailed: outcome.status === 'invalid',
    storageWorks,
    session,
    device,
  }
}
