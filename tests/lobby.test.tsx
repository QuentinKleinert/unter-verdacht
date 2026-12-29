import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { countWords, familyCategoryIds } from '../src/data/catalog.ts'
import { DEVICE_KEY } from '../src/storage/device.ts'
import { family, lobby, people } from '../src/test/helpers.ts'
import { renderApp } from '../src/test/render-app.tsx'

const field = () => screen.getByLabelText('Neuer Name')
const press = (name: string | RegExp) => screen.getByRole('button', { name })
const seats = () =>
  screen
    .queryAllByRole('textbox', { name: /^Name von .* ändern$/ })
    .map((input) => (input as HTMLTextAreaElement).value)

describe('Namensliste', () => {
  it('fügt mit Enter ein und behält den Fokus im Feld', async () => {
    const { user } = renderApp()
    await user.type(field(), '  Anna   Lena {Enter}Jörg{Enter}')
    expect(seats()).toEqual(['Anna Lena', 'Jörg'])
    expect(field()).toHaveFocus()
    expect(field()).toHaveValue('')
    expect(screen.getByText('Noch 1 Person hinzufügen')).toBeInTheDocument()
  })

  it('wartet bei Eingabemethoden das Ende der Komposition ab', () => {
    renderApp()
    fireEvent.change(field(), { target: { value: 'みき' } })
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true })
    expect(seats()).toEqual([])
    fireEvent.keyDown(field(), { key: 'Enter', keyCode: 229 })
    expect(seats()).toEqual([])
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(seats()).toEqual(['みき'])
  })

  it('weist Doppelte ab und schlägt eine Unterscheidung vor', async () => {
    const { user } = renderApp()
    await user.type(field(), 'Anna{Enter} anna {Enter}')
    expect(seats()).toEqual(['Anna'])
    expect(screen.getByText(/„anna K\.“/)).toBeInTheDocument()
  })

  it('zeigt bei mehreren Namen eine Vorschau und übernimmt nur gültige', async () => {
    const { user } = renderApp()
    await user.type(field(), 'Ben{Enter}')
    await user.click(press('Mehrere einfügen'))
    fireEvent.change(screen.getByLabelText(/Ein Name pro Zeile/), {
      target: { value: 'Anna, ben\n\nJean-Luc\nANNA\n' },
    })
    const preview = screen.getByRole('list', { name: 'Vorschau' })
    expect(within(preview).getAllByText('doppelt')).toHaveLength(2)
    await user.click(press('2 Namen übernehmen'))
    expect(seats()).toEqual(['Ben', 'Anna', 'Jean-Luc'])
  })

  it('macht das Entfernen am alten Platz rückgängig', async () => {
    const { user } = renderApp(lobby(family))
    await user.click(press('Ben entfernen'))
    expect(seats()).toEqual(['Anna', 'Cem', 'Dana', 'Emil'])
    await user.click(press('Rückgängig'))
    expect(seats()).toEqual(['Anna', 'Ben', 'Cem', 'Dana', 'Emil'])
  })

  it('tauscht Sitze per Pfeil und per Tastatur am Griff', async () => {
    const { user } = renderApp(lobby(family.slice(0, 3)))
    await user.click(press('Sitze tauschen'))
    await user.click(press('Cem nach oben'))
    expect(seats()).toEqual(['Anna', 'Cem', 'Ben'])
    press(/^Anna verschieben/).focus()
    await user.keyboard('{ArrowDown}')
    expect(seats()).toEqual(['Cem', 'Anna', 'Ben'])
  })

  it('benennt um, lehnt Doppelte ab und verwirft mit Escape', async () => {
    const { user } = renderApp(lobby(family.slice(0, 3)))
    const input = () => screen.getByRole('textbox', { name: /^Name von (Anna|Änne) ändern$/ })
    await user.clear(input())
    await user.type(input(), 'Änne{Enter}')
    expect(seats()).toEqual(['Änne', 'Ben', 'Cem'])
    await user.clear(input())
    await user.type(input(), 'BEN{Enter}')
    expect(seats()).toEqual(['Änne', 'Ben', 'Cem'])
    await user.type(input(), 'x{Escape}')
    expect(seats()).toEqual(['Änne', 'Ben', 'Cem'])
  })

  it('leert die Liste erst nach Rückfrage', async () => {
    const { user } = renderApp(lobby(family))
    await user.click(press('Liste leeren'))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Behalten' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Behalten' }))
    expect(seats()).toHaveLength(5)
    await user.click(press('Liste leeren'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Liste leeren' }))
    expect(seats()).toEqual([])
  })

  it('übernimmt einen noch getippten Namen, wenn jemand auf Start tippt', async () => {
    const { user } = renderApp(lobby(family.slice(0, 2)))
    await user.type(field(), 'Cem')
    await user.click(press('Spiel starten'))
    expect(seats()).toEqual(['Anna', 'Ben', 'Cem'])
    expect(screen.getByText(/3 Personen · 1 Impostor/)).toBeInTheDocument()
  })
})

describe('Einstellungen', () => {
  it('begrenzt Impostoren nach Personenzahl und erklärt eine Senkung', async () => {
    const { user } = renderApp(lobby(people(7), { impostorCount: 3 }))
    expect(press('Impostoren erhöhen')).toBeDisabled()
    await user.click(press('Person 7 entfernen'))
    expect(screen.getByText(/Impostoren von 3 auf 2 gesenkt/)).toBeInTheDocument()
    // Beim Rückgängigmachen steigt die Zahl nicht von selbst.
    await user.click(press('Rückgängig'))
    expect(screen.getByText(/7 Personen · 2 Impostoren/)).toBeInTheDocument()
  })

  it('Schnellwahl ändert nur ihre Felder, danach steht „Eigene Regeln“', async () => {
    const { user } = renderApp(lobby(people(5), { impostorCount: 2, scoring: false }))
    await user.click(press(/^Pokerface/))
    expect(screen.getByText(/5 Personen · 2 Impostoren · 5 Spielrunden/)).toBeInTheDocument()
    expect(press(/^Tipps/)).toHaveTextContent('Aus')
    expect(screen.getByRole('switch', { name: /Punkte und Rangliste/ })).not.toBeChecked()
    await user.click(screen.getByRole('switch', { name: /Kategorie verraten/ }))
    expect(screen.getByText('Eigene Regeln')).toBeInTheDocument()
  })

  it('blendet bei „Einfach zocken“ alles aus, was nur mit Wertung Sinn hat', async () => {
    const { user } = renderApp(lobby(family))
    await user.click(press(/^Einfach zocken/))
    expect(press(/^Einfach zocken/)).toHaveAttribute('aria-pressed', 'true')
    expect(press(/^Spielart/)).toHaveTextContent('Nur Karten')
    expect(press(/^Tipps/)).toHaveTextContent('Ein Wort')
    expect(screen.queryByRole('button', { name: /^Länge/ })).toBeNull()
    for (const name of [/Punkte und Rangliste/, /Einzelstimmen/, /^Ton/]) {
      expect(screen.queryByRole('switch', { name })).toBeNull()
    }
    expect(screen.getByText('5 Personen · 1 Impostor · Nur Karten')).toBeInTheDocument()
    // Eine andere Spielart bringt alles zurück, die Länge ist unverändert.
    await user.click(press(/^Spielart/))
    await user.click(screen.getByLabelText(/Hinweisrunden/))
    await user.click(press('Übernehmen'))
    expect(press(/^Länge/)).toHaveTextContent('10 Spielrunden')
  })

  it('lässt eine leere Kategorienauswahl nicht zu und verwirft beim Schließen', async () => {
    const { user } = renderApp(lobby(family))
    await user.click(press(/^Kategorien/))
    await user.click(press('Keine'))
    expect(press('Wähle mindestens eine Kategorie')).toBeDisabled()
    await user.click(screen.getByLabelText(/Weltraum/))
    expect(press(`${countWords(['all'])} Begriffe übernehmen`)).toBeEnabled()
    expect(screen.getByText(/kennt ihr das Thema ohnehin/)).toBeInTheDocument()
    await user.click(press('Schließen'))
    expect(press(/^Kategorien/)).toHaveTextContent(`${countWords(familyCategoryIds)} Begriffe`)
  })

  it('zeigt bei den Kategorien keine Beispielwörter', async () => {
    const { user } = renderApp(lobby(family))
    await user.click(press(/^Kategorien/))
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/Popcorn|Sofa|Koffer/)
  })

  it('rundet ungültige Zeiten nie um, sondern sperrt die Übernahme', async () => {
    const { user } = renderApp(lobby(family))
    await user.click(press(/^Spielart/))
    await user.click(screen.getByLabelText(/Mit Timer/))
    const minutes = screen.getByLabelText('Minuten')
    const seconds = screen.getByLabelText('Sekunden')
    await user.clear(minutes)
    await user.type(minutes, '0')
    await user.clear(seconds)
    await user.type(seconds, '10')
    expect(press('Übernehmen')).toBeDisabled()
    await user.clear(seconds)
    await user.type(seconds, '75')
    expect(press('Übernehmen')).toBeDisabled()
    await user.clear(seconds)
    await user.type(seconds, '15')
    await user.click(press('Übernehmen'))
    expect(press(/^Spielart/)).toHaveTextContent('Timer 00:15')
  })

  it('merkt Namen nur auf Wunsch und nie Rollen', async () => {
    const { user, unmount } = renderApp(lobby(family.slice(0, 3)))
    expect(localStorage.length).toBe(0)
    await user.click(screen.getByRole('switch', { name: /Namen auf diesem Gerät merken/ }))
    expect(JSON.parse(localStorage.getItem(DEVICE_KEY)!)).toEqual({
      rememberNames: true,
      sound: false,
      names: ['Anna', 'Ben', 'Cem'],
    })
    unmount()
    sessionStorage.clear()
    const next = renderApp()
    await next.user.click(press('Letzte Gruppe übernehmen'))
    expect(seats()).toEqual(['Anna', 'Ben', 'Cem'])
    await next.user.click(screen.getByRole('switch', { name: /Namen auf diesem Gerät merken/ }))
    expect(localStorage.length).toBe(0)
  })
})
