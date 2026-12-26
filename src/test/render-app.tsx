import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { App } from '../App.tsx'
import { createBoot } from '../boot.ts'
import type { GameState } from '../game/types.ts'
import { SESSION_KEY, serializeSession } from '../storage/session.ts'

/** Startet die ganze App, wahlweise aus einem gespeicherten Stand, wie nach einem Reload. */
export function renderApp(state?: GameState) {
  if (state) sessionStorage.setItem(SESSION_KEY, serializeSession(state))
  const user = userEvent.setup()
  const view = render(
    <StrictMode>
      <App boot={createBoot(Date.now())} />
    </StrictMode>,
  )
  return { user, ...view }
}
