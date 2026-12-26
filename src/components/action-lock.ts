import { createContext } from 'react'

/**
 * Sperrt nach jedem Schrittwechsel kurz alle Aktionen am unteren Rand.
 * So trifft ein Doppeltap nie einen Knopf, der eben erst unter dem Finger erschienen ist.
 */
export const ActionLock = createContext(false)
