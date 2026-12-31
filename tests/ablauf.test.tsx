import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { categories, countWords, familyCategoryIds, getWord, wordsIn } from '../src/data/catalog.ts'
import { planHints } from '../src/game/draw.ts'
import { reducer } from '../src/game/reducer.ts'
import type { GameState } from '../src/game/types.ts'
import { STEP_LOCK_MS } from '../src/hooks.ts'
import { SESSION_KEY } from '../src/storage/session.ts'
import {
  deal,
  dealAllCards,
  family,
  lobby,
  people,
  playRound,
  seededRng,
  talkToVote,
  voteAll,
} from '../src/test/helpers.ts'
import { renderApp } from '../src/test/render-app.tsx'

const press = (name: string | RegExp) => screen.getByRole('button', { name })
const tap = (name: string | RegExp) => fireEvent.click(press(name))
const unlock = () => act(() => vi.advanceTimersByTime(STEP_LOCK_MS))
const passTo = (name: string) => screen.getByRole('heading', { name: `Gib das Gerät an ${name}` })
/** Ohne Ziehen: einmal antippen, einmal bestätigen. */
const revealByTap = (name: string) => {
  tap('Mit Tippen aufdecken')
  unlock()
  tap(`Ja, ich bin ${name}`)
  unlock()
}
const secretLabel = () => screen.queryByText(/^(Crewmate|Impostor)$/)

/** Laufende Runde, in der Cem Impostor ist und das Wort „Popcorn“ lautet. */
function started(patch = {}): GameState {
  const table = lobby(family, patch)
  const fixed = deal(table, seededRng(1), {
    wordId: 'film-01',
    impostorIds: ['C'],
    firstSpeakerId: 'C',
    ...planHints(table.settings, getWord('film-01'), ['C'], 'C', undefined, () => 0),
  })
  return reducer(table, { type: 'START', deal: fixed })
}

afterEach(() => vi.useRealTimers())

describe('Geheime Karte', () => {
  const closedCard = () => {
    vi.useFakeTimers()
    renderApp(started())
    unlock()
    const lid = screen.getByTestId('lid')
    Object.defineProperty(lid.parentElement!, 'clientHeight', { configurable: true, value: 400 })
    return lid
  }
  const at = (clientY: number, pointerId = 1, isPrimary = true) => ({
    clientY,
    pointerId,
    isPrimary,
    button: 0,
  })

  it('zeigt das Wort erst ab der Schwelle von 24 % der Kartenhöhe', () => {
    const lid = closedCard()
    fireEvent.pointerDown(lid, at(500))
    fireEvent.pointerMove(lid, at(500 - 95))
    expect(secretLabel()).toBeNull()
    expect(document.body.innerHTML).not.toContain('Popcorn')
    fireEvent.pointerMove(lid, at(500 - 96))
    expect(secretLabel()).toBeInTheDocument()
    expect(screen.getByText('Popcorn')).toBeInTheDocument()
    fireEvent.pointerUp(lid, at(500 - 96))
    expect(document.body.innerHTML).not.toContain('Popcorn')
    unlock()
    expect(press('Verdeckt weitergeben')).toBeEnabled()
  })

  it('zählt einen kurzen Wisch nicht als gesehen', () => {
    const lid = closedCard()
    fireEvent.pointerDown(lid, at(500))
    fireEvent.pointerMove(lid, at(440))
    fireEvent.pointerUp(lid, at(440))
    unlock()
    expect(screen.queryByRole('button', { name: 'Verdeckt weitergeben' })).toBeNull()
    expect(passTo('Anna')).toBeInTheDocument()
  })

  it('deckt mit einem einzelnen Tap nie auf, auch nicht mit einem Doppeltap', () => {
    const lid = closedCard()
    fireEvent.pointerDown(lid, at(500))
    fireEvent.pointerUp(lid, at(500))
    fireEvent.click(lid)
    expect(secretLabel()).toBeNull()
    tap('Mit Tippen aufdecken')
    tap('Ja, ich bin Anna')
    expect(secretLabel()).toBeNull()
    unlock()
    expect(press('Ja, ich bin Anna')).toHaveFocus()
    tap('Ja, ich bin Anna')
    expect(secretLabel()).toBeInTheDocument()
    // Der Knopf darunter ist kurz gesperrt, sonst ginge die Karte gleich wieder zu.
    tap('Verdecken')
    expect(secretLabel()).toBeInTheDocument()
    unlock()
    expect(press('Verdecken')).toHaveFocus()
  })

  it('fragt nach einer Pause neu, wer das Gerät hält', () => {
    closedCard()
    tap('Mit Tippen aufdecken')
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    visibility.mockRestore()
    expect(screen.queryByRole('button', { name: 'Ja, ich bin Anna' })).toBeNull()
    expect(press('Mit Tippen aufdecken')).toBeInTheDocument()
  })

  it('schließt die Karte, bevor das Menü aufgeht', () => {
    closedCard()
    revealByTap('Anna')
    tap('Menü')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('Popcorn')
  })

  it('ignoriert weitere Finger', () => {
    const lid = closedCard()
    fireEvent.pointerDown(lid, at(500))
    fireEvent.pointerMove(lid, at(380, 2, false))
    expect(secretLabel()).toBeNull()
    fireEvent.pointerMove(lid, at(380))
    fireEvent.pointerUp(lid, at(380, 2, false))
    expect(secretLabel()).toBeInTheDocument()
    fireEvent.pointerCancel(lid, at(380))
    expect(secretLabel()).toBeNull()
  })

  it('schließt per Tippen geöffnete Karten nach 15 Sekunden ohne Berührung', () => {
    closedCard()
    revealByTap('Anna')
    expect(screen.getByText('Popcorn')).toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    act(() => vi.advanceTimersByTime(14_000))
    fireEvent.pointerDown(document.body)
    act(() => vi.advanceTimersByTime(14_900))
    expect(screen.getByText('Popcorn')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(200))
    expect(document.body.innerHTML).not.toContain('Popcorn')
  })

  it('sperrt neue Knöpfe kurz, damit ein Doppeltap niemanden überspringt', () => {
    closedCard()
    revealByTap('Anna')
    tap('Verdecken')
    tap('Verdeckt weitergeben')
    expect(press('Verdeckt weitergeben')).toBeDisabled()
    unlock()
    expect(press('Verdeckt weitergeben')).toHaveFocus()
    tap('Verdeckt weitergeben')
    expect(passTo('Ben')).toBeInTheDocument()
    expect(press('Mit Tippen aufdecken')).toBeDisabled()
    tap('Mit Tippen aufdecken')
    unlock()
    expect(press('Mit Tippen aufdecken')).toBeEnabled()
  })
})

describe('Stimmzettel', () => {
  const atVote = (voters: number, patch = {}) => {
    vi.useFakeTimers()
    let state = talkToVote(dealAllCards(started(patch)))
    const { roundId } = state.round!.deal
    for (const voter of family.slice(0, voters)) {
      state = reducer(state, { type: 'OPEN_GATE', roundId, playerId: voter.id })
      const target = voter.id === 'C' ? 'B' : 'C'
      state = reducer(state, {
        type: 'SUBMIT_BALLOT',
        roundId,
        ballot: { voterId: voter.id, suspects: [target], text: `Beitrag ${voter.name}` },
      })
    }
    renderApp(state)
    unlock()
    tap(`Ich bin ${family[voters]!.name}`)
    unlock()
  }
  const answer = () => document.querySelector<HTMLInputElement>('input[name="notiz"]')!
  const structure = () =>
    [...document.querySelectorAll('main *')]
      .filter((element) => element.closest('ul') === null)
      .map((element) => `${element.tagName}.${element.className}`)
      .join(' ')

  it('sieht für Crew und Impostor bis auf zwei Textzeilen gleich aus', () => {
    atVote(1)
    expect(screen.getByText('Dein Tarnwort')).toBeInTheDocument()
    const crew = structure()
    expect(answer()).toHaveAttribute('autocomplete', 'off')
    expect(answer()).toHaveAttribute('autocorrect', 'off')
    expect(answer()).toHaveAttribute('autocapitalize', 'off')
    expect(answer()).toHaveAttribute('spellcheck', 'false')
    expect(answer()).not.toHaveAttribute('placeholder')
    document.body.innerHTML = ''
    sessionStorage.clear()
    atVote(2)
    expect(screen.getByText('Deine Lösung')).toBeInTheDocument()
    expect(structure()).toBe(crew)
    // Frühere Beiträge und die Lösung tauchen nirgends auf.
    expect(document.body.innerHTML).not.toMatch(/Beitrag|Popcorn|harte Reste/)
  })

  it('bietet nur andere Personen an und verrät nicht, ob die Lösung stimmt', () => {
    atVote(2)
    expect(screen.queryByRole('button', { name: 'Cem' })).toBeNull()
    tap('Anna')
    const before = structure()
    fireEvent.change(answer(), { target: { value: 'Popcorn' } })
    expect(structure()).toBe(before)
    fireEvent.submit(answer().form!)
    unlock()
    // Enter führt höchstens zur Prüfung, nie zur Abgabe.
    expect(screen.getByRole('heading', { name: 'Stimmt das so?' })).toBeInTheDocument()
    expect(screen.queryByText(/Zählt|richtig/)).toBeNull()
    tap('Verbindlich abgeben')
    expect(document.body.innerHTML).not.toContain('Popcorn')
    expect(press('Ich bin Dana')).toBeInTheDocument()
  })

  it('verlangt Verdacht und Antwort, ein Pass ersetzt nur die Antwort', () => {
    atVote(0)
    tap('Ich passe')
    expect(answer()).toBeDisabled()
    tap('Prüfen')
    expect(screen.getByText('Wähle noch 1 Person')).toBeInTheDocument()
    tap('Ben')
    tap('Ich passe')
    fireEvent.change(answer(), { target: { value: ' … ' } })
    fireEvent.change(answer(), { target: { value: '   ' } })
    tap('Prüfen')
    expect(screen.getByText(/Schreib etwas oder tippe auf/)).toBeInTheDocument()
    fireEvent.change(answer(), { target: { value: 'x'.repeat(61) } })
    expect(screen.getByText('Höchstens 60 Zeichen')).toBeInTheDocument()
    tap('Ich passe')
    tap('Prüfen')
    unlock()
    expect(screen.getByRole('heading', { name: 'Stimmt das so?' })).toBeInTheDocument()
  })
})

describe('Regeln', () => {
  it('schließt das Beispielwort erst aus, wenn jemand das Beispiel geöffnet hat', async () => {
    const { user } = renderApp(lobby(family))
    await user.click(press('So geht’s'))
    const stored = () => JSON.parse(sessionStorage.getItem(SESSION_KEY)!) as Record<string, unknown>
    expect(JSON.stringify(stored())).toContain('"exampleSeen":false')
    const details = screen.getByText('Eine Runde zum Vorlesen').closest('details')!
    details.open = true
    fireEvent(details, new Event('toggle'))
    expect(JSON.stringify(stored())).toContain('"exampleSeen":true')
  })

  it('zeigt während einer Runde keine Beispiele', () => {
    vi.useFakeTimers()
    renderApp(started())
    unlock()
    tap('Menü')
    tap('Regeln')
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByText('Eine Runde zum Vorlesen')).toBeNull()
    expect(dialog).not.toHaveTextContent('Popcorn')
  })
})

describe('Erschöpfter Wortvorrat', () => {
  const [category] = categories
  const exhausted = (): GameState => ({
    ...playRound(started({ categoryIds: [category!.id] })),
    usedWordIds: ['film-01', ...wordsIn([category!.id]).map((word) => word.id)],
  })

  it('mischt nur nach Bestätigung und nur die gewählten Kategorien neu', () => {
    vi.useFakeTimers()
    renderApp(exhausted())
    unlock()
    tap('Nächste Runde')
    expect(
      screen.getByRole('dialog', { name: 'Ihr habt alle Wörter dieser Auswahl gespielt' }),
    ).toBeInTheDocument()
    tap('Auswahl neu mischen')
    tap('Neu mischen und starten')
    expect(passTo('Anna')).toBeInTheDocument()
    const { usedWordIds } = (
      JSON.parse(sessionStorage.getItem(SESSION_KEY)!) as { state?: GameState } & GameState
    ).state ?? (JSON.parse(sessionStorage.getItem(SESSION_KEY)!) as GameState)
    expect(usedWordIds).toHaveLength(2)
    expect(usedWordIds).toContain('film-01')
  })

  it('erlaubt stattdessen weitere Kategorien', () => {
    vi.useFakeTimers()
    renderApp(exhausted())
    unlock()
    tap('Nächste Runde')
    tap('Kategorien erweitern')
    tap('Familienmix')
    tap(`${countWords(familyCategoryIds)} Begriffe übernehmen`)
    expect(screen.queryByRole('dialog')).toBeNull()
    tap('Nächste Runde')
    expect(passTo('Anna')).toBeInTheDocument()
  })
})

describe('Mehrere Impostoren', () => {
  const group = people(7)
  const impostorIds = ['p2', 'p4', 'p7']

  /** Drei Impostoren, das gewünschte Wort und die echte Tippverteilung. */
  const threeWith = (wordId: string, firstSpeakerId: string, patch = {}) => {
    const table = lobby(group, { hints: 'word', impostorCount: 3, ...patch })
    const plan = planHints(table.settings, getWord(wordId), impostorIds, firstSpeakerId, undefined, seededRng(21))
    const fixed = deal(table, seededRng(1), { wordId, impostorIds, firstSpeakerId, ...plan })
    return reducer(table, { type: 'START', deal: fixed })
  }

  it.each([
    ['Saxofon', 'musik-21', 'p2', 'Impostor fängt an'],
    ['Saxofon', 'musik-21', 'p1', 'Crew fängt an'],
    ['Ellbogen', 'koerper-12', 'p4', 'Impostor fängt an'],
    ['Ellbogen', 'koerper-12', 'p3', 'Crew fängt an'],
  ])('zeigt bei %s (%s, Start %s) auf drei Karten drei Tipps: %s', (solution, wordId, first) => {
    vi.useFakeTimers()
    const state = threeWith(wordId, first)
    const { hintByImpostor } = state.round!.deal
    renderApp(state)
    unlock()
    const seen: string[] = []
    for (const player of group) {
      // Vor dem Aufdecken steht nirgends im Dokument eine Rolle, die Lösung oder ein Tipp.
      expect(document.body.innerHTML).not.toContain(solution)
      expect(secretLabel()).toBeNull()
      revealByTap(player.name)
      const card = secretLabel()!.parentElement!
      const own = hintByImpostor[player.id]
      if (own === undefined) expect(card).toHaveTextContent(solution)
      else {
        expect(card).toHaveTextContent(own!)
        expect(card).not.toHaveTextContent(solution)
        seen.push(own!)
      }
      // Fremde Tipps bleiben auch bei offener Karte unsichtbar.
      for (const [id, tip] of Object.entries(hintByImpostor)) {
        if (id !== player.id) expect(card.textContent).not.toContain(tip)
      }
      tap('Verdecken')
      unlock()
      tap('Verdeckt weitergeben')
      unlock()
    }
    expect(new Set(seen).size).toBe(3)
  })

  it('ordnet bei „Einfach zocken“ jeden Tipp der richtigen Person zu', () => {
    vi.useFakeTimers()
    const state = threeWith('musik-21', 'p1', { talk: { kind: 'cards' } })
    renderApp(dealAllCards(state))
    act(() => vi.advanceTimersByTime(1200))
    tap('Impostoren zeigen')
    for (const tip of Object.values(state.round!.deal.hintByImpostor)) {
      expect(document.body.innerHTML).not.toContain(tip)
    }
    unlock()
    tap('Wort zeigen')
    const rows = screen.getAllByRole('term').map((term) => [
      term.textContent,
      term.nextElementSibling!.textContent,
    ])
    expect(rows).toEqual(
      group
        .filter(({ id }) => impostorIds.includes(id))
        .map(({ id, name }) => [name, state.round!.deal.hintByImpostor[id]]),
    )
  })

  it('nennt bei „Nur Starthilfe“, wer ohne Tipp gespielt hat, und bei „Aus“ nur die Namen', () => {
    vi.useFakeTimers()
    const table = threeWith('musik-21', 'p4', { talk: { kind: 'cards' }, hints: 'starterOnly' })
    const { unmount } = renderApp(dealAllCards(table))
    act(() => vi.advanceTimersByTime(1200))
    tap('Impostoren zeigen')
    unlock()
    tap('Wort zeigen')
    expect(screen.getAllByText('Ohne Tipp')).toHaveLength(2)
    expect(screen.getByText(getWord('musik-21').starter)).toBeInTheDocument()
    unmount()

    renderApp(dealAllCards(threeWith('musik-21', 'p4', { talk: { kind: 'cards' }, hints: 'none' })))
    act(() => vi.advanceTimersByTime(1200))
    tap('Impostoren zeigen')
    unlock()
    tap('Wort zeigen')
    expect(screen.queryByText('Ohne Tipp')).toBeNull()
    expect(screen.getAllByRole('term').map((term) => term.textContent)).toEqual(['Impostoren'])
  })

  it('zeigt nach der Abstimmung bei jedem Versuch den eigenen Tipp', () => {
    vi.useFakeTimers()
    const state = threeWith('koerper-12', 'p1')
    renderApp(voteAll(talkToVote(dealAllCards(state))))
    unlock()
    for (const step of ['Stimmen zeigen', 'Rollen aufdecken', 'Wort und Versuche zeigen']) {
      expect(document.body.innerHTML).not.toContain('Ellbogen')
      tap(step)
      unlock()
    }
    for (const [id, tip] of Object.entries(state.round!.deal.hintByImpostor)) {
      const name = group.find((player) => player.id === id)!.name
      const row = screen.getByRole('group', { name: `Versuch von ${name}` }).closest('li')!
      expect(row).toHaveTextContent(`Tipp: ${tip}`)
    }
  })
})

describe('Einfach zocken', () => {
  const atTable = () => {
    vi.useFakeTimers()
    renderApp(dealAllCards(started({ talk: { kind: 'cards' }, hints: 'word' })))
    act(() => vi.advanceTimersByTime(1200))
  }

  it('führt nach den Karten direkt an den Tisch, ganz ohne Abstimmung', () => {
    atTable()
    expect(screen.getByRole('heading', { name: 'Jetzt seid ihr dran' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /abstimmen|Diskussion|Los geht/ })).toBeNull()
    expect(document.body.innerHTML).not.toMatch(/Popcorn|Punkte/)
    tap('Nächste Runde')
    expect(passTo('Anna')).toBeInTheDocument()
    expect(screen.getByText('Spielrunde 2 ·')).toBeInTheDocument()
  })

  it('zeigt auf Wunsch erst den Impostor, dann das Wort', () => {
    atTable()
    tap('Impostor zeigen')
    expect(screen.getByRole('heading', { name: 'Der Impostor war' })).toBeInTheDocument()
    expect(screen.getByText('Cem')).toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('Popcorn')
    unlock()
    tap('Wort zeigen')
    expect(screen.getByText('Popcorn')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Wort zeigen' })).toBeNull()
  })

  it('sperrt „Nächste Runde“ länger, damit ein Doppeltap keine Runde kostet', () => {
    vi.useFakeTimers()
    renderApp(dealAllCards(started({ talk: { kind: 'cards' } })))
    unlock()
    tap('Nächste Runde')
    expect(screen.getByRole('heading', { name: 'Jetzt seid ihr dran' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1200))
    expect(press('Nächste Runde')).toBeEnabled()
  })

  it('bietet im Menü nur an, was hier passt', () => {
    atTable()
    tap('Menü')
    expect(screen.queryByRole('button', { name: /ersetzen|austeilen/ })).toBeNull()
    tap(/^Zur Lobby/)
    tap('Zur Lobby')
    expect(press('Spiel starten')).toBeInTheDocument()
    expect(screen.getByText('5 Personen · 1 Impostor · Nur Karten')).toBeInTheDocument()
  })

  it('teilt nach einer mitgelesenen Karte ohne Umweg neu aus', () => {
    vi.useFakeTimers()
    renderApp(started({ talk: { kind: 'cards' } }))
    unlock()
    const wordBefore = JSON.stringify(sessionStorage)
    tap('Menü')
    tap(/Neu austeilen$/)
    tap('Neu austeilen')
    expect(passTo('Anna')).toBeInTheDocument()
    expect(screen.getByText('Spielrunde 1 ·')).toBeInTheDocument()
    expect(JSON.stringify(sessionStorage)).not.toBe(wordBefore)
  })

  it('erklärt in den Regeln weder Abstimmung noch Punkte', () => {
    atTable()
    tap('Menü')
    tap('Regeln')
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Entscheidet am Tisch.')
    expect(dialog).not.toHaveTextContent(/Punkte|Tarnwort|Stimmt geheim ab/)
  })
})

describe('Große Gruppen', () => {
  it.each([3, 5, 8, 20, 50])('verteilt an %i Personen in Sitzreihenfolge', (count) => {
    vi.useFakeTimers()
    const table = lobby(people(count))
    renderApp(reducer(table, { type: 'START', deal: deal(table, seededRng(count)) }))
    for (let i = 1; i <= count; i += 1) {
      unlock()
      revealByTap(`Person ${i}`)
      expect(secretLabel()).toBeInTheDocument()
      tap('Verdecken')
      expect(secretLabel()).toBeNull()
      unlock()
      tap('Verdeckt weitergeben')
    }
    expect(screen.getByRole('heading', { name: /Alle bereit/ })).toBeInTheDocument()
  })
})
