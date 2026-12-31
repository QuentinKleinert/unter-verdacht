import { test as base, expect, type Locator, type Page } from '@playwright/test'
import { balancedWeights, drawRound, impostorCounts, unusedWords } from '../src/game/draw.ts'
import { getWord } from '../src/data/catalog.ts'
import type { Deal, GameState } from '../src/game/types.ts'

/*
 * Bedienung der App aus Sicht der Tests. Alles läuft über sichtbare Texte und Schaltflächen.
 * Feste Auslosungen entstehen nur hier: Der Test ersetzt `Math.random` im Browser.
 */

/** Jeder Test schlägt fehl, wenn die Seite Fehler meldet, etwas loggt oder nach außen funkt. */
export const test = base.extend<{ sauber: void }>({
  sauber: [
    async ({ page, baseURL }, use) => {
      const noise: string[] = []
      page.on('console', (message) => noise.push(`Konsole: ${message.text()}`))
      page.on('pageerror', (error) => {
        const report = error.stack ?? error.message
        // Playwrights eigener Klick-Wächter scheitert in WebKit manchmal an Ereignissen ohne Koordinaten.
        if (!report.includes('expectHitTarget')) noise.push(`Fehler: ${report}`)
      })
      page.on('request', (request) => {
        const url = request.url()
        const own = url.startsWith(`${baseURL}/`) && !url.includes('?') && request.method() === 'GET'
        if (!own && !url.startsWith('data:')) noise.push(`Anfrage: ${request.method()} ${url}`)
      })
      await use()
      // Playwright fügt in WebKit für Aufnahmen ein eigenes Stylesheet ein, das die CSP zu Recht abweist.
      const tool = (line: string) =>
        Boolean(process.env.SHOTS_DIR) && line.includes('Refused to apply a stylesheet')
      expect(noise.filter((line) => !tool(line))).toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

export const SESSION_KEY = 'unter-verdacht:session:v1'
export const familie = ['Anna', 'Ben', 'Cem', 'Dana', 'Emil']

export const button = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name })
export const heading = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('heading', { level: 1, name })

export async function snapshot(page: Page): Promise<GameState> {
  const raw = await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY)
  expect(raw, 'gespeicherter Spielstand').not.toBeNull()
  const parsed = JSON.parse(raw!) as { state?: GameState } & GameState
  return parsed.state ?? parsed
}

export async function openLobby(page: Page, names: string[] = familie) {
  await page.goto('/')
  await addNames(page, names)
}

export async function addNames(page: Page, names: string[]) {
  await button(page, 'Mehrere einfügen').click()
  await page.getByLabel(/Ein Name pro Zeile/).fill(names.join('\n'))
  await button(page, /Namen? übernehmen$/).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

type Wish = { wordId: string; impostors: string[]; first: string; hint?: 0 | 1 }

/** Zufallswerte, mit denen die App genau diese Runde zieht. */
export function ticketsFor(state: GameState, wish: Wish): number[] {
  const idOf = (name: string) => state.players.find((player) => player.name === name)!.id
  const middle = (index: number, length: number) => {
    if (index < 0) throw new Error('Wunsch ist in dieser Lage nicht ziehbar')
    return (index + 0.5) / length
  }

  let pool = unusedWords(state.settings.categoryIds, state.usedWordIds)
  if (pool.length > 1) pool = pool.filter((word) => word.id !== state.lastWordId)
  if (state.exampleSeen && pool.length > 1) pool = pool.filter((word) => word.id !== 'film-01')
  const tickets = [middle(pool.findIndex((word) => word.id === wish.wordId), pool.length)]

  const counts = impostorCounts(state.results)
  const weights = balancedWeights(state.players.map(({ id }) => counts.get(id) ?? 0))
  const seats = state.players.map(({ id }, i) => ({ id, weight: weights[i]! }))
  for (const name of wish.impostors) {
    const at = seats.findIndex((seat) => seat.id === idOf(name))
    const sum = (list: typeof seats) => list.reduce((total, seat) => total + seat.weight, 0)
    tickets.push((sum(seats.slice(0, at)) + seats[at]!.weight / 2) / sum(seats))
    seats.splice(at, 1)
  }

  const previous = state.results.at(-1)?.firstSpeakerId
  const starters = state.players.filter(({ id }) => id !== previous)
  tickets.push(middle(starters.findIndex(({ id }) => id === idOf(wish.first)), starters.length))
  const word = getWord(wish.wordId)
  const recent = state.recentHintsByWord?.[word.id] ?? [state.hintIndexByWord[word.id]]
  const all = word.hints.map((_, i) => i)
  const fresh = all.filter((i) => !recent.includes(i))
  const options = fresh.length ? fresh : all
  const mode = state.settings.hints
  if (mode === 'word' || mode === 'wordWithStarter') {
    const number = wish.impostors.filter((name) => mode === 'word' || name !== wish.first).length
    if (number) {
      tickets.push(middle(wish.hint === undefined ? 0 : options.indexOf(wish.hint), options.length))
      for (let i = 1; i < number; i++) tickets.push(0)
    }
  } else if (mode === 'sentence' && wish.impostors.length > 1) {
    for (let i = 0; i < word.hints.length; i++) tickets.push(0)
  }

  // Gegenprobe mit der echten Ziehung, bevor der Browser sie ausführt.
  const queue = [...tickets]
  const outcome = drawRound(state, 'probe', () => queue.shift()!)
  if (!outcome.ok) throw new Error('Wortvorrat erschöpft')
  expect(outcome.deal.wordId).toBe(wish.wordId)
  expect([...outcome.deal.impostorIds].sort()).toEqual(wish.impostors.map(idOf).sort())
  expect(outcome.deal.firstSpeakerId).toBe(idOf(wish.first))
  return tickets
}

/** Legt die nächste Ziehung fest. Muss direkt vor dem Tap stehen, der die Runde startet. */
export async function rig(page: Page, wish: Wish) {
  const state = await snapshot(page)
  // Die Revanche beginnt mit leeren Ergebnissen.
  const context = state.phase.name === 'FINAL' ? { ...state, results: [] } : state
  await page.evaluate((queue) => {
    const original = Math.random
    Math.random = () => queue.shift() ?? original()
  }, ticketsFor(context, wish))
}

export async function start(page: Page) {
  await button(page, 'Spiel starten').click()
  const intro = button(page, /^(Verstanden|Karten austeilen|Los geht’s)/)
  await expect(intro.or(handover(page))).toBeVisible()
  if (await intro.isVisible()) await intro.click()
  await expect(handover(page)).toBeVisible()
}

/**
 * Beginnt mit einem gespeicherten Spielstand, so wie nach einem Neuladen. Ein zweites Neuladen
 * im selben Test behält den Stand, den die App inzwischen selbst geschrieben hat.
 */
export async function resume(page: Page, state: unknown) {
  await page.addInitScript(
    ([key, raw]) => {
      if (!sessionStorage.getItem('gesetzt')) sessionStorage.setItem(key, raw)
      sessionStorage.setItem('gesetzt', '1')
    },
    [SESSION_KEY, typeof state === 'string' ? state : JSON.stringify(state)] as const,
  )
  await page.goto('/')
}

/** Geschlossene Übergabe, wahlweise für eine bestimmte Person. */
export const handover = (page: Page, name?: string): Locator =>
  heading(page, name === undefined ? /^Gib das Gerät an / : new RegExp(`^Gib das Gerät an ${name}$`))

export async function deal(page: Page): Promise<Deal> {
  return (await snapshot(page)).round!.deal
}

/* ---------- Karten ---------- */

export const lid = (page: Page) => page.getByTestId('lid')

export async function lidBox(page: Page) {
  // Erst messen, wenn der Bildschirmwechsel steht und der Deckel sich nicht mehr von selbst bewegt.
  await expect(button(page, 'Mit Tippen aufdecken')).toBeEnabled()
  await expect
    .poll(() => lid(page).evaluate((element) => element.getAnimations().length), { intervals: [30] })
    .toBe(0)
  const box = (await lid(page).boundingBox())!
  const threshold = Math.min(124, Math.max(64, box.height * 0.24))
  return { x: box.x + box.width / 2, y: box.y + box.height - 32, threshold, box }
}

/** Zieht die Karte auf und hält sie. Der Rückgabewert lässt los. */
export async function dragOpen(page: Page) {
  const { x, y, threshold } = await lidBox(page)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y - threshold - 12, { steps: 6 })
  return () => page.mouse.up()
}

/** Der Weg ohne Ziehen: antippen und bestätigen. */
export async function tapOpen(page: Page, name: string) {
  await button(page, 'Mit Tippen aufdecken').click()
  await button(page, `Ja, ich bin ${name}`).click()
}

export type SeenCard = { name: string; text: string }

/** Eine Person schaut nach und gibt verdeckt weiter. */
export async function viewCard(page: Page, how: 'drag' | 'tap' = 'tap'): Promise<SeenCard> {
  const name = (await handover(page).textContent())!.replace('Gib das Gerät an ', '').trim()
  let release: () => Promise<void>
  if (how === 'drag') release = await dragOpen(page)
  else {
    await tapOpen(page, name)
    release = () => button(page, 'Verdecken').click()
  }
  const secret = page.getByText(/^(Crewmate|Impostor)$/)
  await expect(secret).toBeVisible()
  const text = await secret.locator('..').innerText()
  await release()
  await expect(secret).toHaveCount(0)
  await button(page, 'Verdeckt weitergeben').click()
  return { name, text }
}

export async function viewAllCards(page: Page, how: 'drag' | 'tap' = 'tap'): Promise<SeenCard[]> {
  const people = (await snapshot(page)).players.length
  const cards: SeenCard[] = []
  for (let i = 0; i < people; i += 1) cards.push(await viewCard(page, how))
  await expect(heading(page, /Alle bereit/)).toBeVisible()
  return cards
}

/* ---------- Gespräch und Abstimmung ---------- */

export async function talkLaps(page: Page, laps = 2) {
  await button(page, 'Los geht’s').click()
  for (let lap = 1; lap <= laps; lap += 1) {
    await expect(heading(page, `Hinweisrunde ${lap} von ${laps}`)).toBeVisible()
    await button(page, lap === laps ? 'Zur Diskussion' : 'Umlauf fertig').click()
  }
  await button(page, 'Geheim abstimmen').click()
}

export type Vote = { suspects: string[]; text?: string | null }

export async function vote(page: Page, name: string, { suspects, text = null }: Vote) {
  await button(page, `Ich bin ${name}`).click()
  for (const suspect of suspects) await button(page, suspect).click()
  if (text === null) await button(page, 'Ich passe').click()
  else await page.locator('input[name="notiz"]').fill(text)
  await button(page, 'Prüfen').click()
  await button(page, 'Verbindlich abgeben').click()
}

export async function voteAll(page: Page, votes: Record<string, Vote>) {
  for (const [name, choice] of Object.entries(votes)) await vote(page, name, choice)
  await expect(page.getByText('Alle Stimmen sind drin')).toBeVisible()
}

export async function revealAll(page: Page) {
  for (const step of ['Stimmen zeigen', 'Rollen aufdecken', 'Wort und Versuche zeigen']) {
    await button(page, step).click()
  }
  await expect(heading(page, 'Das gesuchte Wort')).toBeVisible()
}

/** Punkte der letzten gewerteten Runde nach Namen. */
export async function lastDelta(page: Page): Promise<Record<string, number>> {
  const { players, results } = await snapshot(page)
  const { delta } = results.at(-1)!
  return Object.fromEntries(players.map(({ id, name }) => [name, delta[id]!]))
}

/** Alles, was im Dokument steht: Text, Attribute und Eingaben, auch Unsichtbares. */
export const everythingInPage = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.outerHTML +
      [...document.querySelectorAll('input, textarea')]
        .map((field) => (field as HTMLInputElement).value)
        .join(' '),
  )

/** Reduzierte Bewegung hält lange Testpartien kurz. Der Ablauf bleibt derselbe. */
export const calm = (page: Page) => page.emulateMedia({ reducedMotion: 'reduce' })

/** Kürzt nur die Doppeltap-Sperre. Für lange Partien, in denen sie nicht Thema ist. */
export async function skipStepLock(page: Page) {
  await page.addInitScript(() => {
    const original = window.setTimeout
    window.setTimeout = ((run: TimerHandler, ms?: number, ...rest: unknown[]) =>
      original(run, ms === 380 ? 0 : ms, ...rest)) as typeof window.setTimeout
  })
}
