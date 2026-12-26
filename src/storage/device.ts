import { z } from 'zod'
import { checkName, cleanName } from '../game/names.ts'
import type { SafeStorage } from './browser.ts'

export const DEVICE_KEY = 'unter-verdacht:device:v1'

/** Nur ausdrücklich gewünschte Geräteeinstellungen. Nie Rollen, Wörter oder Stimmzettel. */
export type DevicePrefs = {
  rememberNames: boolean
  sound: boolean
  names: string[]
}

export const defaultPrefs: DevicePrefs = { rememberNames: false, sound: false, names: [] }

const schema = z.object({
  rememberNames: z.boolean(),
  sound: z.boolean(),
  names: z.array(z.string()),
})

export function loadPrefs(storage: SafeStorage): DevicePrefs {
  const raw = storage.read(DEVICE_KEY)
  if (raw === null) return defaultPrefs
  try {
    const prefs = schema.parse(JSON.parse(raw))
    const names: string[] = []
    if (prefs.rememberNames) {
      for (const name of prefs.names) if (checkName(name, names) === null) names.push(cleanName(name))
    }
    return { ...prefs, names }
  } catch {
    return defaultPrefs
  }
}

export function savePrefs(storage: SafeStorage, prefs: DevicePrefs): void {
  if (!prefs.rememberNames && !prefs.sound) {
    storage.remove(DEVICE_KEY)
    return
  }
  storage.write(
    DEVICE_KEY,
    JSON.stringify({ ...prefs, names: prefs.rememberNames ? prefs.names : [] }),
  )
}
