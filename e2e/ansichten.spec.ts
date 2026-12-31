import type { Page } from '@playwright/test'
import { allCategoryIds, getWord, wordsIn } from '../src/data/catalog.ts'
import { drawRound, wordVersion } from '../src/game/draw.ts'
import { reducer, toSnapshot } from '../src/game/reducer.ts'
import { dealAllCards, lobby, seededRng } from '../src/test/helpers.ts'
import { inspect } from './layout.ts'
import {
  button,
  dragOpen,
  expect,
  handover,
  heading,
  lid,
  openLobby,
  resume,
  rig,
  SESSION_KEY,
  skipStepLock,
  snapshot,
  start,
  talkLaps,
  tapOpen,
  test,
  viewCard,
  vote,
  voteAll,
} from './spiel.ts'

/** Alle Ansichten einer Partie, in jeder geforderten Größe, mit einem sehr langen Namen. */

const LANG = 'Anna-Magdalena von Hohenstein'
const people = [LANG, 'Ben', 'Zoë', 'Dana', 'Emil', 'Jean-Luc']

const allWords = wordsIn(allCategoryIds)

const sizes = [
  { id: '320x568', width: 320, height: 568 },
  { id: '390x844', width: 390, height: 844 },
  { id: '844x390', width: 844, height: 390 },
  // iPhone quer mit eingeblendeten Safari-Leisten, gemessen im Simulator.
  { id: '750x292', width: 750, height: 292 },
  { id: '768x1024', width: 768, height: 1024 },
  { id: '1024x768', width: 1024, height: 768 },
  { id: '1366x1024', width: 1366, height: 1024 },
]

async function tour(page: Page, run: string) {
  const look = (view: string) => inspect(page, view, run)

  await skipStepLock(page)
  await page.goto('/')
  await look('01-lobby-leer')
  await button(page, 'Mehrere einfügen').click()
  await page.getByLabel(/Ein Name pro Zeile/).fill([...people, 'ben'].join('\n'))
  await look('03-mehrere')
  await button(page, '6 Namen übernehmen').click()
  await look('04-lobby')
  await button(page, 'Liste leeren').click()
  await look('04-liste-leeren')
  await button(page, 'Behalten').click()
  await button(page, 'Impostoren erhöhen').click()
  for (const [row, view] of [
    [/^Tipps/, '05-tipps'],
    [/^Spielart/, '06-spielart'],
    [/^Kategorien/, '07-kategorien'],
    [/^Länge/, '08-laenge'],
  ] as const) {
    await button(page, row).click()
    await look(view)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await page.getByText('Weitere Einstellungen').click()
  await page.getByRole('switch', { name: /Kategorie verraten/ }).click()
  await page.getByRole('switch', { name: /Einzelstimmen zeigen/ }).click()
  await look('09-weitere')

  await rig(page, { wordId: 'feiern-19', impostors: ['Zoë', 'Dana'], first: LANG })
  await button(page, 'Spiel starten').click()
  await page.getByText('Wie zählen die Punkte?').click()
  await look('10-regelseite')
  await button(page, 'Karten austeilen').click()
  await look('11-uebergabe')
  // Unter dem Finger darf nichts verrutschen, weder beim ersten noch beim zweiten Nachsehen.
  const frame = () => lid(page).locator('..').boundingBox()
  const closed = await frame()
  const release = await dragOpen(page)
  await look('12-karte-crew')
  expect(await frame()).toEqual(closed)
  await release()
  await look('13-karte-gesehen')
  const seen = await frame()
  const releaseAgain = await dragOpen(page)
  expect(await frame()).toEqual(seen)
  await releaseAgain()
  await button(page, 'Verdeckt weitergeben').click()
  await viewCard(page)
  await expect(handover(page, 'Zoë')).toBeVisible()
  await button(page, 'Mit Tippen aufdecken').click()
  await look('14-nachfrage')
  await button(page, 'Ja, ich bin Zoë').click()
  await look('15-karte-impostor')
  await button(page, 'Verdecken').click()
  await button(page, 'Verdeckt weitergeben').click()
  for (let i = 0; i < 3; i += 1) await viewCard(page)
  await look('16-bereit')
  await button(page, 'Menü').click()
  await look('17-menue')
  await button(page, 'Regeln').click()
  await look('02-regeln')
  await button(page, 'Verstanden').click()
  await button(page, 'Menü').click()
  await button(page, /^Wort verraten/).click()
  await look('18-ersetzen')
  await button(page, 'Weiterspielen').click()

  await button(page, 'Los geht’s').click()
  await look('19-umlauf')
  await button(page, 'Umlauf fertig').click()
  await expect(heading(page, 'Hinweisrunde 2 von 2')).toBeVisible()
  await button(page, 'Zur Diskussion').click()
  await look('20-diskussion')
  await button(page, 'Geheim abstimmen').click()
  await look('21-uebergabe-stimme')
  await button(page, `Ich bin ${LANG}`).click()
  await look('22-stimmzettel')
  // Beide Rollen sehen ein gleich hohes Feld, damit aus der Ferne nichts auffällt.
  const question = async () => (await page.locator('form label').boundingBox())!.height
  const crewHeight = await question()
  await button(page, 'Zoë').click()
  await button(page, 'Dana').click()
  await page.locator('input[name="notiz"]').fill('Überraschungsparty')
  await look('23-stimmzettel-voll')
  await button(page, 'Prüfen').click()
  await look('24-pruefen')
  await button(page, 'Verbindlich abgeben').click()
  await vote(page, 'Ben', { suspects: ['Zoë', LANG], text: 'Schwerelosigkeit' })
  await button(page, 'Ich bin Zoë').click()
  await look('24-stimmzettel-impostor')
  expect(await question()).toBe(crewHeight)
  await button(page, 'Verdecken').click()
  await vote(page, 'Zoë', { suspects: [LANG, 'Ben'], text: 'Donaudampfschifffahrtsgesellschaft' })
  await vote(page, 'Dana', { suspects: ['Zoë', LANG] })
  await vote(page, 'Emil', { suspects: ['Zoë', 'Ben'], text: 'Eimer' })
  await vote(page, 'Jean-Luc', { suspects: ['Zoë', 'Emil'] })
  await look('25-alle-drin')
  await button(page, 'Stimmen zeigen').click()
  await look('26-stimmen')
  await button(page, 'Rollen aufdecken').click()
  await look('27-rollen')
  await button(page, 'Wort und Versuche zeigen').click()
  await page.getByText('Unsere Tarnwörter').click()
  await page.getByText('Wer hat wen verdächtigt?').click()
  await look('28-wort')
  await button(page, 'Ergebnis bestätigen').click()
  await look('29-ergebnis')
  await button(page, 'Zwischenstand').click()
  await page.locator('summary').filter({ hasText: LANG }).click()
  await look('30-zwischenstand')
  await button(page, 'Partie jetzt beenden').click()
  await look('31-beenden')
  await button(page, 'Partie beenden').click()
  await look('32-endstand')
}

for (const size of sizes) {
  test(`Alle Ansichten bei ${size.id}`, async ({ page, browserName }) => {
    await page.setViewportSize(size)
    await tour(page, `${browserName}-${size.id}`)
  })
}

test('Alle Ansichten mit 150 % Schriftgröße', async ({ page, browserName }) => {
  await page.addInitScript(() => {
    const enlarge = () => document.documentElement?.style.setProperty('font-size', '150%')
    enlarge()
    document.addEventListener('DOMContentLoaded', enlarge)
  })
  await tour(page, `${browserName}-gross`)
})

/** Seltenere Ansichten: Uhr, freie Runde, große Gruppe, Ersatzrunde, Partie ohne Punkte. */
async function sideTour(page: Page, run: string) {
  const look = (view: string) => inspect(page, view, run)
  const begin = async () => {
    const people = (await snapshot(page)).players.length
    for (let i = 0; i < people; i += 1) await viewCard(page)
    await button(page, 'Los geht’s').click()
  }

  await skipStepLock(page)
  await openLobby(page, ['Anna', 'Ben', LANG])
  await button(page, /^Schnelle Runde/).click()
  await button(page, /^Länge/).click()
  await page.getByLabel('Endlos').check()
  await button(page, 'Übernehmen').click()
  await button(page, /^Tipps/).click()
  await page.getByLabel('Kurzer Satz').check()
  await button(page, 'Übernehmen').click()
  await page.getByText('Weitere Einstellungen').click()
  await page.getByRole('switch', { name: /Punkte und Rangliste/ }).click()

  await rig(page, { wordId: 'film-01', impostors: ['Anna'], first: LANG })
  await start(page)
  await tapOpen(page, 'Anna')
  await look('40-karte-satz')
  await button(page, 'Verdecken').click()
  await button(page, 'Verdeckt weitergeben').click()
  await viewCard(page)
  await viewCard(page)
  await button(page, 'Los geht’s').click()
  await look('41-timer-bereit')
  await button(page, 'Zeit starten').click()
  await look('42-timer-laeuft')
  await button(page, 'Zur Diskussion').click()
  await look('43-timer-frage')
  await button(page, 'Weiterspielen').click()
  await button(page, 'Pause').click()
  await look('44-timer-pause')
  // Reload mit abgelaufener Frist: Die Uhr rechnet sofort neu.
  await button(page, 'Fortsetzen').click()
  await page.evaluate((key) => {
    const raw = sessionStorage.getItem(key)!
    sessionStorage.setItem(key, raw.replace(/"deadlineMs":\d+/, '"deadlineMs":1000'))
  }, SESSION_KEY)
  await page.reload()
  await look('45-timer-um')
  await button(page, 'Menü').click()
  await button(page, /^Karte mitgelesen/).click()
  await button(page, 'Runde ersetzen').click()
  await look('46-ersatzrunde')
  await button(page, 'Ersatzrunde starten').click()
  await begin()
  await button(page, 'Zeit starten').click()
  await button(page, 'Zur Diskussion').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Zur Diskussion' }).click()
  await button(page, 'Geheim abstimmen').click()
  await voteAll(page, {
    Anna: { suspects: ['Ben'] },
    Ben: { suspects: [LANG] },
    [LANG]: { suspects: ['Anna'] },
  })
  await button(page, 'Stimmen zeigen').click()
  await look('47-gleichstand')
  await button(page, 'Rollen aufdecken').click()
  await button(page, 'Wort und Versuche zeigen').click()
  await button(page, 'Ergebnis bestätigen').click()
  await look('48-ergebnis-ohne-punkte')
  await button(page, 'Partie beenden').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Partie beenden' }).click()
  await look('49-endstand-ohne-punkte')
}

for (const size of sizes.filter(({ id }) => ['320x568', '844x390', '750x292', '1024x768'].includes(id))) {
  test(`Uhr, Ersatzrunde und Partie ohne Punkte bei ${size.id}`, async ({ page, browserName }) => {
    await page.setViewportSize(size)
    await sideTour(page, `${browserName}-${size.id}`)
  })
}

/** „Einfach zocken“: nur Karten, keine Abstimmung, zwei Impostoren mit langen Namen. */
async function cardsTour(page: Page, run: string) {
  const look = (view: string) => inspect(page, view, run)
  await skipStepLock(page)
  await openLobby(page, people)
  await button(page, /^Einfach zocken/).click()
  await button(page, 'Impostoren erhöhen').click()
  await look('80-lobby-zocken')
  await button(page, /^Spielart/).click()
  await look('81-spielart')
  await page.keyboard.press('Escape')
  await rig(page, { wordId: 'feiern-19', impostors: [LANG, 'Dana'], first: LANG })
  await button(page, 'Spiel starten').click()
  await look('82-regelseite')
  await button(page, 'Karten austeilen').click()
  await button(page, 'Menü').click()
  await look('83-menue')
  await button(page, 'Schließen').click()
  for (let i = 0; i < people.length; i += 1) await viewCard(page)
  await look('84-am-tisch')
  await button(page, 'Impostoren zeigen').click()
  await look('85-impostoren')
  await button(page, 'Wort zeigen').click()
  await look('86-wort')
  await expect(button(page, 'Nächste Runde')).toBeEnabled()
}

for (const size of sizes.filter(({ id }) => ['320x568', '390x844', '750x292', '768x1024'].includes(id))) {
  test(`Einfach zocken bei ${size.id}`, async ({ page, browserName }) => {
    await page.setViewportSize(size)
    await cardsTour(page, `${browserName}-${size.id}`)
  })
}

/** Laufende Runde „Einfach zocken“ mit fester Verteilung, ohne alle Karten einzeln weiterzureichen. */
function cardsRound(names: string[], wordId: string, impostorIds: string[], tips: string[]) {
  const players = names.map((name, i) => ({ id: `p${i + 1}`, name }))
  const table = lobby(players, {
    hints: 'sentence',
    impostorCount: impostorIds.length,
    talk: { kind: 'cards' },
  })
  const word = getWord(wordId)
  const deal = {
    roundId: 'r-ansicht',
    settings: table.settings,
    wordId,
    impostorIds,
    firstSpeakerId: 'p1',
    hintByImpostor: Object.fromEntries(impostorIds.map((id, i) => [id, tips[i]!])),
    hintIndex: null,
    wordVersion: wordVersion(word),
  }
  return reducer(table, { type: 'START', deal })
}

const pairOf = (wordId: string, a: string, b: string) => {
  const { hints } = getWord(wordId)
  const [first, second] = [a, b].sort((x, y) => hints.indexOf(x) - hints.indexOf(y))
  return `Was verbindet „${first}“ und „${second}“?`
}

for (const size of sizes.filter(({ id }) => ['320x568', '750x292', '390x844'].includes(id))) {
  test(`Längste Satzfragen bei ${size.id}`, async ({ page, browserName }) => {
    await page.setViewportSize(size)
    // Das längste Paar im Bestand und das Paar mit dem längsten einzelnen Wort.
    const longest = allWords
      .map(({ id, hints }) => ({ id, top: [...hints].sort((a, b) => b.length - a.length) }))
      .sort((a, b) => (b.top[0]! + b.top[1]!).length - (a.top[0]! + a.top[1]!).length)[0]!
    const [a, b, c] = longest.top as [string, string, string]
    const tips = [pairOf(longest.id, a, b), pairOf(longest.id, a, c)]
    await resume(page, toSnapshot(cardsRound([LANG, 'Ben', 'Cem', 'Dana', 'Emil'], longest.id, ['p1', 'p2'], tips)))
    const release = await dragOpen(page)
    const shown = page.getByText(tips[0]!, { exact: true })
    await expect(shown).toBeVisible()
    await inspect(page, '90-satzfrage', `${browserName}-${size.id}`)
    await release()
    await expect(shown).toHaveCount(0)
  })

  test(`Auflösung mit 24 Impostoren bei ${size.id}`, async ({ page, browserName }) => {
    await page.setViewportSize(size)
    await skipStepLock(page)
    const names = [LANG, ...Array.from({ length: 49 }, (_, i) => `Gast ${i + 2}`)]
    const base = lobby(names.map((name, i) => ({ id: `p${i + 1}`, name })), {
      hints: 'sentence',
      impostorCount: 24,
      talk: { kind: 'cards' },
    })
    const outcome = drawRound(base, 'r-gross', seededRng(12))
    if (!outcome.ok) throw new Error('Wortvorrat erschöpft')
    const state = dealAllCards(reducer(base, { type: 'START', deal: outcome.deal }))
    await resume(page, toSnapshot(state))
    await button(page, 'Impostoren zeigen').click()
    await inspect(page, '91-viele-impostoren', `${browserName}-${size.id}`)
    await button(page, 'Wort zeigen').click()
    await expect(page.locator('dl > div')).toHaveCount(24)
    const last = page.locator('dl > div').last()
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport()
    await inspect(page, '92-viele-tipps', `${browserName}-${size.id}`)
    await expect(button(page, 'Nächste Runde')).toBeInViewport()
  })
}

test('50 Personen: Sitzkreis und Stimmzettel mit Suche', async ({ page, browserName }) => {
  const run = `${browserName}-50`
  const names = Array.from({ length: 50 }, (_, i) => `Gast ${String(i + 1).padStart(2, '0')}`)
  await openLobby(page, names)
  await expect(page.getByText(/Mit 50 Personen dauert das Herumgeben länger/)).toBeVisible()
  await inspect(page, '60-lobby', run)
  // Eine echte Zuteilung, aber ohne 50-mal weiterzureichen: gespeicherte Übergabe vorspulen.
  await start(page)
  await page.evaluate((key) => {
    const raw = sessionStorage.getItem(key)!
    sessionStorage.setItem(key, raw.replace('"name":"DEAL_GATE","index":0', '"name":"DEAL_GATE","index":49'))
  }, SESSION_KEY)
  await page.reload()
  await viewCard(page)
  await inspect(page, '61-bereit', run)
  await talkLaps(page)
  await button(page, 'Ich bin Gast 01').click()
  await page.getByLabel('Namen suchen').fill('gast 3')
  await expect(page.locator('ul button[aria-pressed]')).toHaveCount(10)
  await button(page, 'Gast 37').click()
  await page.getByLabel('Namen suchen').fill('zz')
  await expect(page.getByText('Niemand heißt so ähnlich.')).toBeVisible()
  // Die Auswahl bleibt auch beim Filtern sichtbar und lösbar.
  await expect(page.getByRole('list', { name: 'Ausgewählt' })).toContainText('Gast 37')
  await inspect(page, '62-stimmzettel', run)
})

// Die längsten Wörter und Tippsätze, jeweils mit eingeblendeter Kategorie.
for (const [wordId, text, category, role] of [
  ['all-16', 'Schwerelosigkeit', 'Weltraum & Science-Fiction', 'Crew'],
  ['all-15', 'Schwarzes Loch', 'Weltraum & Science-Fiction', 'Crew'],
  ['feiern-19', 'Überraschungsparty', 'Feste & Feiern', 'Crew'],
  ['maerchen-17', 'Fliegender Teppich', 'Märchen & Fantasie', 'Crew'],
  ['aktionen-10', 'Schon eine kleine Entfernung macht es schwer verständlich.', 'Was wir tun', 'Impostor'],
  ['all-13', 'Er zieht manchmal eine leuchtende Spur hinter sich her.', 'Weltraum & Science-Fiction', 'Impostor'],
] as const) {
  test(`„${text}“ liegt auf dem kleinsten Telefon nie unter dem Finger`, async ({ page, browserName }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await openLobby(page, ['Anna', 'Ben', 'Cem'])
    await button(page, /^Kategorien/).click()
    await button(page, 'Alle').click()
    await button(page, /Begriffe übernehmen$/).click()
    await page.getByText('Weitere Einstellungen').click()
    await page.getByRole('switch', { name: /Kategorie verraten/ }).click()
    const first = role === 'Impostor' ? 'Anna' : 'Ben'
    await rig(page, { wordId, impostors: [role === 'Impostor' ? 'Anna' : 'Cem'], first })
    await start(page)
    const release = await dragOpen(page)
    const shown = page.getByText(text, { exact: true })
    await expect(shown).toBeVisible()
    await expect(page.getByText(category)).toBeVisible()
    await inspect(page, `70-${wordId}`, `${browserName}-320x568`)

    // Eine Fingerkuppe von 44 px liegt in der Endposition unter dem Text, nicht darauf.
    const box = (await shown.boundingBox())!
    const card = (await page.getByTestId('lid').locator('..').boundingBox())!
    const finger = card.y + card.height - 32 - Math.max(64, card.height * 0.24) - 22
    expect(box.y + box.height).toBeLessThan(finger)
    await release()
  })
}

test('Per Tastatur: Fokus bleibt im Dialog und kehrt danach zurück', async ({ page, browserName }) => {
  await openLobby(page, ['Anna', 'Ben', 'Cem'])
  for (const row of [/^Tipps/, /^Spielart/, /^Kategorien/, /^Länge/, 'So geht’s', 'Liste leeren'] as const) {
    const opener = button(page, row)
    await opener.focus()
    await opener.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
      const outside = await page.evaluate(() => {
        const active = document.activeElement
        return active !== document.body && !active?.closest('dialog[open]') ? active?.outerHTML : null
      })
      expect(outside, `Fokus verlässt „${row}“`).toBeNull()
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(opener).toBeFocused()
  }
})
