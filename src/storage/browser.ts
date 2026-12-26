/** Kleiner Zugriff auf den Browserspeicher, der bei gesperrtem Speicher nie wirft. */
export type SafeStorage = {
  read(key: string): string | null
  write(key: string, value: string): boolean
  remove(key: string): void
}

export function safeStorage(kind: 'sessionStorage' | 'localStorage'): SafeStorage {
  const open = (): Storage | null => {
    try {
      return window[kind]
    } catch {
      return null
    }
  }
  return {
    read(key) {
      try {
        return open()?.getItem(key) ?? null
      } catch {
        return null
      }
    },
    write(key, value) {
      try {
        const storage = open()
        if (!storage) return false
        storage.setItem(key, value)
        return true
      } catch {
        return false
      }
    },
    remove(key) {
      try {
        open()?.removeItem(key)
      } catch {
        // Ohne Speicher gibt es nichts zu löschen.
      }
    },
  }
}
