import type { Page } from '@playwright/test'
import published from '../tests/fixtures/spielstand-e4e8a28.json' with { type: 'json' }
import {
  button,
  calm,
  deal,
  dragOpen,
  everythingInPage,
  expect,
  familie,
  handover,
  heading,
  lastDelta,
  lid,
  lidBox,
  openLobby,
  resume,
  revealAll,
  rig,
  SESSION_KEY,
  skipStepLock,
  snapshot,
  start,
  talkLaps,
  tapOpen,
  test,
  viewAllCards,
  viewCard,
  vote,
  voteAll,
} from './spiel.ts'

/* Ganze Partien aus Abschnitt 11 des Briefings, gespielt über die sichtbare Oberfläche. */

const POPCORN = 'film-01'
const STARTHILFE = 'Am Boden bleiben oft harte Reste.'

test('Standardpartie: Situation A, zehn Wertungen und Revanche', async ({ page }) => {
  test.setTimeout(120_000)
  await skipStepLock(page)
  await openLobby(page)
  await rig(page, { wordId: POPCORN, impostors: ['Cem'], first: 'Cem' })
  await start(page)

  const cards = await viewAllCards(page, 'drag')
  expect(cards.map((card) => card.name)).toEqual(familie)
  for (const { name, text } of cards) {
    expect(text).toContain(name === 'Cem' ? STARTHILFE : 'Popcorn')
    if (name === 'Cem') expect(text).not.toContain('Popcorn')
    else expect(text).not.toMatch(/Impostor|Rascheln|Kino|Boden/)
  }

  // Erst jetzt ist die Startperson öffentlich. Wort, Tipp und Kategorie bleiben verborgen.
  await expect(page.getByText('fängt an')).toBeVisible()
  await button(page, 'Los geht’s').click()
  await expect(page.getByText(/Danach Dana, dann Emil/)).toBeVisible()
  expect(await everythingInPage(page)).not.toMatch(/Popcorn|harte Reste|Film & Fernsehen/)
  await button(page, 'Umlauf fertig').click()
  await expect(page.getByText(/Danach Emil, dann Anna/)).toBeVisible()
  await button(page, 'Zur Diskussion').click()
  await button(page, 'Geheim abstimmen').click()

  await vote(page, 'Anna', { suspects: ['Cem'], text: 'Salz' })
  await vote(page, 'Ben', { suspects: ['Cem'], text: 'Eimer' })
  await vote(page, 'Cem', { suspects: ['Ben'], text: 'Chips' })
  await vote(page, 'Dana', { suspects: ['Ben'], text: 'Film' })
  await expect(button(page, 'Stimmen zeigen')).toHaveCount(0)
  await vote(page, 'Emil', { suspects: ['Cem'], text: null })

  await button(page, 'Stimmen zeigen').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Cem' })).toContainText('Eindeutig verdächtigt')
  expect(await everythingInPage(page)).not.toMatch(/Popcorn|Chips|Enttarnt/)
  await button(page, 'Rollen aufdecken').click()
  await expect(page.getByText('Enttarnt')).toBeVisible()
  expect(await everythingInPage(page)).not.toMatch(/Popcorn|Chips/)
  await button(page, 'Wort und Versuche zeigen').click()
  await expect(page.getByText('Popcorn', { exact: true })).toBeVisible()
  await expect(page.getByText('„Chips“')).toBeVisible()

  // Gruppenentscheidung: Wirkung sofort sichtbar, aber noch nichts gebucht.
  const preview = page.locator('section').filter({ hasText: 'Vorschau' })
  await expect(preview).toContainText('Die Crew gewinnt')
  await button(page, 'Zählt').click()
  await expect(preview).toContainText('Der Impostor gewinnt')
  await expect(preview).toContainText(/Anna \+2\s*Ben \+2\s*Cem \+3\s*Dana \+0\s*Emil \+2/)
  await button(page, 'Zählt nicht').click()
  await expect(preview).toContainText(/Anna \+3\s*Ben \+3\s*Cem \+0\s*Dana \+1\s*Emil \+3/)
  expect((await snapshot(page)).results).toHaveLength(0)

  await button(page, 'Ergebnis bestätigen').click()
  await expect(heading(page, 'Die Crew gewinnt!')).toBeVisible()
  expect(await lastDelta(page)).toEqual({ Anna: 3, Ben: 3, Cem: 0, Dana: 1, Emil: 3 })
  await page.reload()
  await expect(heading(page, 'Die Crew gewinnt!')).toBeVisible()
  expect((await snapshot(page)).results).toHaveLength(1)

  await button(page, 'Zwischenstand').click()
  await expect(page.locator('summary').first()).toContainText('Anna')
  await expect(page.getByText('1 Spielrunde gespielt von 10')).toBeVisible()

  await calm(page)
  const words = new Set([POPCORN])
  for (let round = 2; round <= 10; round += 1) {
    await button(page, 'Nächste Runde').click()
    await expect(page.getByText(`Spielrunde ${round} von 10`)).toBeVisible()
    const { wordId, impostorIds } = await deal(page)
    expect(words.has(wordId), 'kein Wort doppelt').toBe(false)
    words.add(wordId)
    const { players } = await snapshot(page)
    const impostor = players.find(({ id }) => id === impostorIds[0])!.name
    const other = familie.find((name) => name !== impostor)!
    await viewAllCards(page)
    await talkLaps(page)
    await voteAll(
      page,
      Object.fromEntries(
        familie.map((name) => [name, { suspects: [name === impostor ? other : impostor] }]),
      ),
    )
    await revealAll(page)
    await button(page, 'Ergebnis bestätigen').click()
    await expect(heading(page, 'Die Crew gewinnt!')).toBeVisible()
  }

  // Zehn von zehn: keine elfte Runde, genau ein Finale.
  await expect(button(page, 'Nächste Runde')).toHaveCount(0)
  await button(page, 'Zum Endstand').click()
  await expect(page.getByText('Nach 10 Spielrunden')).toBeVisible()
  const final = await snapshot(page)
  expect(final.results).toHaveLength(10)
  expect(final.round).toBeNull()

  await button(page, 'Revanche mit derselben Gruppe').click()
  await expect(page.getByText('Spielrunde 1 von 10')).toBeVisible()
  const rematch = await snapshot(page)
  expect(rematch.results).toHaveLength(0)
  expect(rematch.players.map((player) => player.name)).toEqual(familie)
  expect(rematch.usedWordIds).toHaveLength(11)
  expect(words.has(rematch.round!.deal.wordId)).toBe(false)
})

test.describe('Finger hebt ab', () => {
  test.beforeEach(async ({ page }) => {
    await openLobby(page)
    await rig(page, { wordId: POPCORN, impostors: ['Cem'], first: 'Cem' })
    await start(page)
  })

  const secret = /Popcorn|Crewmate|Dein Tipp|Rascheln/

  test('Knapp ziehen zeigt nichts, weit genug ziehen zeigt das Wort, loslassen verdeckt sofort', async ({
    page,
  }) => {
    const { x, y, threshold } = await lidBox(page)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - threshold + 6, { steps: 5 })
    expect(await everythingInPage(page)).not.toMatch(secret)
    await page.mouse.up()
    // Ein abgebrochener kurzer Wisch zählt nicht als gesehen.
    await expect(handover(page, 'Anna')).toBeVisible()
    await expect(button(page, 'Verdeckt weitergeben')).toHaveCount(0)

    const release = await dragOpen(page)
    await expect(page.getByText('Popcorn', { exact: true })).toBeVisible()
    await expect(button(page, 'Verdeckt weitergeben')).toHaveCount(0)
    // Zurück unter die Schwelle verdeckt, ohne loszulassen.
    await page.mouse.move(x, y - threshold + 20)
    expect(await everythingInPage(page)).not.toMatch(secret)
    await page.mouse.move(x, y - threshold - 10)
    await expect(page.getByText('Popcorn', { exact: true })).toBeVisible()
    await release()
    expect(await everythingInPage(page)).not.toMatch(secret)

    await button(page, 'Verdeckt weitergeben').click()
    await expect(handover(page, 'Ben')).toBeVisible()
    expect(await everythingInPage(page)).not.toMatch(secret)
    expect(await everythingInPage(page)).not.toContain('Anna')
  })

  for (const [name, interrupt] of [
    ['pointercancel', () => document.querySelector('[data-testid="lid"]')!.dispatchEvent(
      new PointerEvent('pointercancel', { pointerId: 1, bubbles: true }),
    )],
    ['Escape', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
    ['Fensterwechsel', () => window.dispatchEvent(new Event('blur'))],
    ['pagehide', () => window.dispatchEvent(new PageTransitionEvent('pagehide'))],
    ['Drehen', () => window.dispatchEvent(new Event('orientationchange'))],
  ] as const) {
    test(`${name} verdeckt die Karte sofort`, async ({ page }) => {
      await dragOpen(page)
      await expect(page.getByText('Popcorn', { exact: true })).toBeVisible()
      await page.evaluate(interrupt)
      expect(await everythingInPage(page)).not.toMatch(secret)
      // Mehrfaches Auslösen bleibt harmlos, die Runde ist unverändert.
      await page.evaluate(interrupt)
      await page.mouse.up()
      expect(await everythingInPage(page)).not.toMatch(secret)
      expect((await deal(page)).wordId).toBe(POPCORN)
    })
  }

  test('Echter Finger: zweiter Finger und Doppeltap überspringen niemanden', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Mehrfinger-Eingabe lässt sich nur in Chromium simulieren')
    // Einmal nachsehen, damit „Verdeckt weitergeben“ schon da ist.
    await (await dragOpen(page))()
    await expect(button(page, 'Verdeckt weitergeben')).toBeEnabled()
    const { x, y, threshold } = await lidBox(page)
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number; id: number }[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })

    await touch('touchStart', [{ x, y, id: 1 }])
    for (let step = 1; step <= 6; step += 1) {
      await touch('touchMove', [{ x, y: y - ((threshold + 12) * step) / 6, id: 1 }])
    }
    await expect(page.getByText('Popcorn', { exact: true })).toBeVisible()
    const held = { x, y: y - threshold - 12, id: 1 }

    // Der zweite Finger tippt auf „Verdeckt weitergeben“: gesperrt, solange die Karte offen ist.
    const next = (await button(page, 'Verdeckt weitergeben').boundingBox())!
    const second = { x: next.x + next.width / 2, y: next.y + next.height / 2, id: 2 }
    await touch('touchStart', [held, second])
    await touch('touchMove', [held])
    await expect(page.getByText('Popcorn', { exact: true })).toBeVisible()
    await touch('touchEnd', [])
    await expect(page.getByText('Popcorn', { exact: true })).toHaveCount(0)

    await page.touchscreen.tap(second.x, second.y)
    await page.touchscreen.tap(second.x, second.y)
    await page.touchscreen.tap(second.x, second.y)
    await expect(handover(page, 'Ben')).toBeVisible()
    expect((await snapshot(page)).phase).toMatchObject({ name: 'DEAL_GATE', index: 1 })
  })
})

test('Zwei Impostoren: Situation C mit richtigem Versuch von Dana', async ({ page }) => {
  await calm(page)
  const people = ['Anna', 'Ben', 'Cem', 'Dana', 'Emil', 'Fina']
  await openLobby(page, people)
  await button(page, 'Impostoren erhöhen').click()
  await rig(page, { wordId: POPCORN, impostors: ['Cem', 'Dana'], first: 'Anna', hint: 0 })
  await start(page)

  const cards: Record<string, string> = {}
  for (const name of people) {
    await tapOpen(page, name)
    await expect(page.getByText(/^(Crewmate|Impostor)$/)).toBeVisible()
    cards[name] = await page.locator('body').innerText()
    await button(page, 'Verdecken').click()
    await button(page, 'Verdeckt weitergeben').click()
  }
  for (const [name, other] of [['Cem', 'Dana'], ['Dana', 'Cem']] as const) {
    expect(cards[name]).toContain('Dein Tipp')
    expect(cards[name]).toContain(name === 'Cem' ? 'Rascheln' : 'Kino')
    expect(cards[name]).not.toContain(name === 'Cem' ? 'Kino' : 'Rascheln')
    expect(cards[name]).not.toContain('Popcorn')
    expect(cards[name]).not.toContain(other)
  }

  await talkLaps(page)
  await voteAll(page, {
    Anna: { suspects: ['Cem', 'Dana'], text: 'Salz' },
    Ben: { suspects: ['Cem', 'Dana'], text: 'Kino' },
    Cem: { suspects: ['Anna', 'Ben'], text: 'Chips' },
    Dana: { suspects: ['Cem', 'Anna'], text: '  pop-CORN ' },
    Emil: { suspects: ['Cem', 'Ben'], text: 'Butter' },
    Fina: { suspects: ['Cem', 'Emil'] },
  })
  await button(page, 'Stimmen zeigen').click()
  await expect(page.getByText('Eindeutig verdächtigt')).toHaveCount(1)
  await expect(page.getByText('Gleichstand', { exact: true })).toHaveCount(3)
  await button(page, 'Rollen aufdecken').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Cem' })).toContainText('Enttarnt')
  await expect(page.getByRole('listitem').filter({ hasText: 'Dana' })).toContainText('Unentdeckt')
  await button(page, 'Wort und Versuche zeigen').click()
  await button(page, 'Ergebnis bestätigen').click()
  await expect(heading(page, 'Die Impostoren gewinnen!')).toBeVisible()
  expect(await lastDelta(page)).toEqual({ Anna: 2, Ben: 2, Cem: 0, Dana: 5, Emil: 1, Fina: 1 })
})

test.describe('Ohne Tipps', () => {
  test('Per Tastatur und mit reduzierter Bewegung, der Impostor fängt an', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openLobby(page)
    await button(page, /^Pokerface/).click()
    await rig(page, { wordId: POPCORN, impostors: ['Ben'], first: 'Ben' })
    await start(page)
    for (const name of familie) {
      await expect(handover(page, name)).toBeFocused()
      await expect(button(page, 'Mit Tippen aufdecken')).toBeEnabled()
      await button(page, 'Mit Tippen aufdecken').press('Enter')
      // Ab hier wandert der Fokus von selbst mit. Es genügt, Enter zu drücken.
      await expect(button(page, `Ja, ich bin ${name}`)).toBeEnabled()
      await expect(button(page, `Ja, ich bin ${name}`)).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(button(page, 'Verdecken')).toBeEnabled()
      await expect(button(page, 'Verdecken')).toBeFocused()
      const text = await page.locator('body').innerText()
      expect(text).toContain(name === 'Ben' ? 'Kein Tipp' : 'Popcorn')
      expect(text).not.toMatch(/Kategorie|Film & Fernsehen|Boden|Rascheln|Kino/)
      if (name === 'Ben') expect(text).toContain('Hör gut zu und bluffe.')
      await page.keyboard.press('Escape')
      await expect(page.getByText(/^(Crewmate|Impostor)$/)).toHaveCount(0)
      await expect(button(page, 'Verdeckt weitergeben')).toBeEnabled()
      await expect(button(page, 'Verdeckt weitergeben')).toBeFocused()
      await page.keyboard.press('Enter')
    }
    await expect(heading(page, /Alle bereit/)).toBeFocused()
    expect(Object.values((await deal(page)).hintByImpostor)).toEqual([null])
  })
})

/** Tab in den Hintergrund und zurück, wie es Safari und Chrome melden. */
async function switchAway(page: Page) {
  await page.evaluate(() => {
    const set = (value: string) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    set('hidden')
    set('visible')
  })
}

test('Unterbrechung: Tabwechsel, Neuladen und Zurück-Taste verdecken immer', async ({ page }) => {
  await openLobby(page)
  await start(page)
  const before = await deal(page)

  await viewCard(page)
  await tapOpen(page, 'Ben')
  const secret = page.getByText(/^(Crewmate|Impostor)$/)
  await expect(secret).toBeVisible()
  await switchAway(page)
  await expect(secret).toHaveCount(0)
  // Ben hat schon nachgesehen, darf also weitergeben oder die Karte noch einmal öffnen.
  await expect(button(page, 'Verdeckt weitergeben')).toBeVisible()
  await button(page, 'Mit Tippen aufdecken').click()
  await expect(secret).toBeVisible()
  await page.reload()
  await expect(handover(page, 'Ben')).toBeVisible()
  await expect(secret).toHaveCount(0)
  expect(await deal(page)).toEqual(before)
  // Nach dem Neuladen muss Ben noch einmal bewusst aufdecken.
  await expect(button(page, 'Verdeckt weitergeben')).toHaveCount(0)
  await tapOpen(page, 'Ben')
  await button(page, 'Verdecken').click()
  await button(page, 'Verdeckt weitergeben').click()
  for (let i = 0; i < 3; i += 1) await viewCard(page)
  await talkLaps(page)

  await vote(page, 'Anna', { suspects: ['Ben'], text: 'Geheimbeitrag' })
  await vote(page, 'Ben', { suspects: ['Anna'], text: 'Zweitbeitrag' })
  await page.reload()
  await expect(button(page, 'Ich bin Cem')).toBeVisible()
  await button(page, 'Ich bin Cem').click()
  expect(await everythingInPage(page)).not.toMatch(/Geheimbeitrag|Zweitbeitrag/)

  // Cems Entwurf überlebt eine Sperre, ist unter der Abdeckung aber nicht im Dokument.
  await button(page, 'Dana').click()
  await page.locator('input[name="notiz"]').fill('Halbfertig')
  await button(page, 'Verdecken').click()
  await expect(button(page, 'Ich bin Cem')).toBeVisible()
  expect(await everythingInPage(page)).not.toContain('Halbfertig')
  expect(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY)).not.toContain('Halbfertig')
  await button(page, 'Ich bin Cem').click()
  await expect(page.locator('input[name="notiz"]')).toHaveValue('Halbfertig')
  await switchAway(page)
  await expect(button(page, 'Ich bin Cem')).toBeVisible()

  await page.goBack()
  await page.goForward()
  await expect(button(page, 'Ich bin Cem')).toBeVisible()
  expect(await everythingInPage(page)).not.toMatch(/Geheimbeitrag|Zweitbeitrag|Halbfertig|Crewmate/)
  expect((await snapshot(page)).round!.ballots).toHaveLength(2)
})

test.describe('Zeit und freie Runde', () => {
  test('Timer: pausieren, fortsetzen, ablaufen, verlängern', async ({ page }) => {
    await page.clock.install()
    await openLobby(page, ['Anna', 'Ben', 'Cem'])
    await button(page, /^Schnelle Runde/).click()
    await start(page)
    await viewAllCards(page)
    await button(page, 'Los geht’s').click()
    const timer = page.getByRole('timer')
    await expect(timer).toHaveText('01:30')
    await page.clock.runFor(5_000)
    await expect(timer).toHaveText('01:30')

    await button(page, 'Zeit starten').click()
    await page.clock.runFor(31_000)
    await expect(timer).toHaveText(/00:5[89]/)
    await button(page, 'Pause').click()
    const frozen = await timer.innerText()
    await page.clock.runFor(60_000)
    await expect(timer).toHaveText(frozen)

    await button(page, 'Fortsetzen').click()
    await page.clock.runFor(65_000)
    await expect(timer).toHaveText('00:00')
    await expect(page.getByText('Zeit ist um · aktuellen Umlauf fertig sprechen')).toBeVisible()
    await page.clock.runFor(120_000)
    // Nach Ablauf passiert nichts von selbst.
    expect((await snapshot(page)).phase.name).toBe('TALK')
    await expect(timer).toHaveText('00:00')

    await button(page, '30 Sekunden').click()
    await expect(timer).toHaveText(/00:(30|29)/)
    await page.clock.runFor(10_000)
    await button(page, 'Zur Diskussion').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Zur Diskussion' }).click()
    await expect(heading(page, 'Wer hat sich auffällig verhalten?')).toBeVisible()
    await page.clock.runFor(60_000)
    // Beim Zurückgehen ist die Restzeit pausiert und erhalten.
    await button(page, 'Zurück zum Gespräch').click()
    await expect(timer).toHaveText(/00:(20|19|18)/)
    await expect(button(page, 'Fortsetzen')).toBeVisible()
  })

  test('Frei: kein Countdown, ein Knopf für alle', async ({ page }) => {
    await openLobby(page, ['Anna', 'Ben', 'Cem'])
    await button(page, /^Spielart/).click()
    await page.getByLabel('Frei').check()
    await button(page, 'Übernehmen').click()
    await start(page)
    await viewAllCards(page)
    await button(page, 'Los geht’s').click()
    await expect(page.getByRole('timer')).toHaveCount(0)
    await expect(page.getByRole('contentinfo').getByRole('button')).toHaveCount(1)
    await button(page, 'Wir sind fertig').click()
    await expect(button(page, 'Geheim abstimmen')).toBeVisible()
  })
})

test('Einfach zocken: drei Runden ohne Abstimmung, dann zurück in die Lobby', async ({ page }) => {
  test.setTimeout(120_000)
  await calm(page)
  await openLobby(page)
  await button(page, /^Einfach zocken/).click()
  await rig(page, { wordId: POPCORN, impostors: ['Cem'], first: 'Ben', hint: 0 })
  await start(page)
  const cards = []
  for (let i = 0; i < familie.length; i += 1) cards.push(await viewCard(page, i < 2 ? 'drag' : 'tap'))
  expect(cards.map(({ text }) => /Impostor/.test(text))).toEqual([false, false, true, false, false])
  expect(cards[2]!.text).toContain('Rascheln')
  expect(cards[0]!.text).toContain('Popcorn')

  // Am Tisch: kein Wort, kein Timer, keine Abstimmung. Neu laden ändert nichts.
  const table = heading(page, 'Jetzt seid ihr dran')
  await expect(table).toBeVisible()
  await expect(page.getByText('fängt an')).toBeVisible()
  expect(await everythingInPage(page)).not.toMatch(/Popcorn|Rascheln|abstimmen|Punkte/)
  await page.reload()
  await expect(table).toBeVisible()
  await button(page, 'Impostor zeigen').click()
  await expect(page.locator('main').getByText('Cem', { exact: true })).toBeVisible()
  expect(await everythingInPage(page)).not.toContain('Popcorn')
  await button(page, 'Wort zeigen').click()
  await expect(page.getByText('Popcorn', { exact: true })).toBeVisible()

  // Zweite Runde startet aus der Auflösung, die dritte direkt vom Tisch.
  for (const round of [2, 3]) {
    await button(page, 'Nächste Runde').click()
    await expect(page.getByText(`Spielrunde ${round} ·`)).toBeVisible()
    for (let i = 0; i < familie.length; i += 1) await viewCard(page)
    await expect(table).toBeVisible()
  }
  const { results, usedWordIds, players } = await snapshot(page)
  expect(results).toHaveLength(3)
  expect(new Set(usedWordIds).size).toBe(3)
  expect(new Set(results.map((result) => result.wordId)).size).toBe(3)

  await button(page, 'Menü').click()
  await button(page, /^Zur Lobby/).click()
  await button(page, 'Zur Lobby').click()
  await expect(button(page, 'Spiel starten')).toBeVisible()
  const back = await snapshot(page)
  expect(back.players).toEqual(players)
  expect(back.settings.talk).toEqual({ kind: 'cards' })
  expect(back.usedWordIds).toHaveLength(3)
})

for (const [solution, wordId, first] of [
  ['Saxofon', 'musik-21', 'Ben'],
  ['Ellbogen', 'koerper-12', 'Anna'],
] as const) {
  test(`Drei Impostoren bei „${solution}“: drei Karten, drei Tipps, auch nach Neuladen`, async ({ page }) => {
    await calm(page)
    await skipStepLock(page)
    await openLobby(page, [...familie, 'Fee', 'Gül'])
    await button(page, /^Einfach zocken/).click()
    await button(page, 'Impostoren erhöhen').click()
    await button(page, 'Impostoren erhöhen').click()
    const impostors = ['Ben', 'Dana', 'Gül']
    await rig(page, { wordId, impostors, first })
    await start(page)
    const original = await deal(page)
    const { players } = await snapshot(page)
    const tipOf = (name: string) =>
      original.hintByImpostor[players.find((player) => player.name === name)!.id]!
    expect(new Set(impostors.map(tipOf)).size).toBe(3)

    for (const { name } of players) {
      if (name === 'Dana') {
        // Neu laden bei offener Karte: Dana ist weiter dran und sieht danach dieselbe Karte.
        await tapOpen(page, name)
        await expect(page.getByText(tipOf(name), { exact: true })).toBeVisible()
        await page.reload()
        await expect(handover(page, name)).toBeVisible()
        expect(await everythingInPage(page)).not.toContain(tipOf(name))
        expect(await deal(page)).toEqual(original)
      }
      const card = await viewCard(page, name === 'Gül' ? 'drag' : 'tap')
      expect(card.name).toBe(name)
      const expected = impostors.includes(name) ? tipOf(name) : solution
      expect(card.text).toContain(expected)
      for (const other of [solution, ...impostors.map(tipOf)]) {
        if (other !== expected) expect(card.text.split('\n')).not.toContain(other)
      }
    }

    await button(page, 'Impostoren zeigen').click()
    expect(await everythingInPage(page)).not.toContain(solution)
    await button(page, 'Wort zeigen').click()
    for (const name of impostors) {
      const row = page.locator('dl > div').filter({ has: page.getByText(name, { exact: true }) })
      await expect(row).toContainText(tipOf(name))
    }
  })
}

test('Spielstand der früheren Fassung: laufende Runde geht mit denselben Karten weiter', async ({ page }) => {
  await calm(page)
  await skipStepLock(page)
  await resume(page, published)
  await expect(handover(page, 'Cem')).toBeVisible()
  await expect(page.getByText(/ließ sich nicht wiederherstellen/)).toHaveCount(0)
  // Damals bekamen beide denselben Tipp, den es inzwischen nicht mehr gibt.
  expect((await viewCard(page)).text).toContain('Platz')
  await page.reload()
  expect(await deal(page)).toEqual(published.round.deal)
  expect((await viewCard(page)).text).toContain('Platz')
  expect((await viewCard(page)).text).toContain('Ellbogen')
  await button(page, 'Impostoren zeigen').click()
  await button(page, 'Wort zeigen').click()
  await expect(page.getByText('Platz', { exact: true })).toHaveCount(2)
  await button(page, 'Nächste Runde').click()
  await expect(handover(page, 'Anna')).toBeVisible()
  const next = Object.values((await deal(page)).hintByImpostor)
  expect(new Set(next).size).toBe(2)
})

test('Abbruch: Runde ersetzen, vorzeitig beenden, Daten löschen', async ({ page }) => {
  await calm(page)
  await openLobby(page, ['Anna', 'Ben', 'Cem'])
  await rig(page, { wordId: POPCORN, impostors: ['Cem'], first: 'Anna' })
  await start(page)
  await viewAllCards(page)
  await talkLaps(page)
  await voteAll(page, {
    Anna: { suspects: ['Cem'], text: 'Salz' },
    Ben: { suspects: ['Cem'] },
    Cem: { suspects: ['Ben'], text: 'Chips' },
  })
  await revealAll(page)
  // Ein Doppeltap wertet genau einmal und startet nicht gleich die nächste Runde.
  await expect(button(page, 'Ergebnis bestätigen')).toBeEnabled()
  await button(page, 'Ergebnis bestätigen').dblclick()
  await expect(heading(page, 'Die Crew gewinnt!')).toBeVisible()
  expect((await snapshot(page)).results).toHaveLength(1)
  await button(page, 'Nächste Runde').click()

  const second = await deal(page)
  await viewAllCards(page)
  await talkLaps(page)
  await vote(page, 'Anna', { suspects: ['Ben'], text: 'Verworfen' })
  await button(page, 'Menü').click()
  await button(page, /^Wort verraten/).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Eure Punkte bleiben unverändert')
  await expect(button(page, 'Weiterspielen')).toBeFocused()
  await button(page, 'Runde ersetzen').click()

  await expect(heading(page, 'Diese Runde zählt nicht')).toBeVisible()
  const voided = await page.evaluate((key) => sessionStorage.getItem(key)!, SESSION_KEY)
  expect(voided).not.toMatch(/Verworfen|Salz|Chips/)
  await button(page, 'Ersatzrunde starten').click()
  await expect(page.getByText('Spielrunde 2 von 10')).toBeVisible()
  const replacement = await snapshot(page)
  expect(replacement.results).toHaveLength(1)
  expect(replacement.round!.deal.roundId).not.toBe(second.roundId)
  expect([POPCORN, second.wordId]).not.toContain(replacement.round!.deal.wordId)
  expect(replacement.round!.ballots).toEqual([])

  await button(page, 'Menü').click()
  await button(page, /^Runde abbrechen/).click()
  await button(page, 'Partie beenden').click()
  await expect(page.getByText('Nach 1 Spielrunde')).toBeVisible()
  await button(page, 'Zur Lobby').click()
  await expect(page.getByText(/Wörter habt ihr schon gespielt/)).toBeVisible()
  await button(page, 'Ganz neue Partie mit allen Wörtern').click()
  expect((await snapshot(page)).usedWordIds).toEqual([])

  await page.evaluate(() => localStorage.setItem('fremder-schluessel', 'bleibt'))
  await page.getByText('Weitere Einstellungen').click()
  await button(page, 'Gespeicherte Daten löschen').click()
  await button(page, 'Alles löschen').click()
  await expect(page.getByText('Noch 3 Personen hinzufügen')).toBeVisible()
  expect(
    await page.evaluate(() => [Object.keys(sessionStorage), Object.keys(localStorage)].flat()),
  ).toEqual(['fremder-schluessel'])
})

test('Nach dem Laden läuft eine ganze Runde ohne Netz und ohne Anfragen', async ({ page, context, baseURL }) => {
  await calm(page)
  await openLobby(page, ['Anna', 'Ben', 'Cem'])
  await page.waitForLoadState('networkidle')
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await context.setOffline(true)
  await start(page)
  await viewAllCards(page)
  await talkLaps(page)
  await voteAll(page, {
    Anna: { suspects: ['Ben'], text: 'Größe łódź' },
    Ben: { suspects: ['Cem'] },
    Cem: { suspects: ['Anna'] },
  })
  await revealAll(page)
  await button(page, 'Ergebnis bestätigen').click()
  await button(page, 'Zwischenstand').click()
  await expect(heading(page, 'Zwischenstand')).toBeVisible()
  expect(requests).toEqual([])
  expect(page.url()).toBe(`${baseURL}/`)
  await context.setOffline(false)
})

test('Gesperrter Speicher: Hinweis und trotzdem spielbar', async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ['sessionStorage', 'localStorage'] as const) {
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException('gesperrt', 'SecurityError')
        },
      })
    }
  })
  await openLobby(page, ['Anna', 'Ben', 'Cem'])
  await expect(page.getByText(/Neuladen kann diese Partie beenden/)).toBeVisible()
  await button(page, 'Hinweis schließen').click()
  await button(page, 'Spiel starten').click()
  await button(page, 'Karten austeilen').click()
  for (let i = 0; i < 3; i += 1) await viewCard(page)
  await expect(heading(page, /Alle bereit/)).toBeVisible()
})

for (const [name, value] of [
  ['kein JSON', '{kaputt'],
  ['unbekannte Version', '{"schemaVersion":99}'],
  ['leeres Objekt', '{}'],
] as const) {
  test(`Ungültiger Spielstand (${name}) führt mit Hinweis in die Lobby`, async ({ page }) => {
    await resume(page, value)
    await expect(page.getByText(/ließ sich nicht wiederherstellen/)).toBeVisible()
    await expect(heading(page, 'Wer sitzt am Tisch?')).toBeVisible()
    await expect(lid(page)).toHaveCount(0)
  })
}
