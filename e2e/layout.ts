import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

type Problem = string

/** Sucht Überlauf, abgeschnittene Texte und zu kleine Tippflächen in der aktuellen Ansicht. */
export async function layoutProblems(page: Page): Promise<Problem[]> {
  return page.evaluate(() => {
    const problems: string[] = []
    const width = document.documentElement.clientWidth
    if (document.scrollingElement!.scrollWidth > width) {
      problems.push(`Seite ist ${document.scrollingElement!.scrollWidth}px statt ${width}px breit`)
    }
    const dialog = document.querySelector('dialog[open]')
    const root = dialog ?? document.body
    const label = (el: Element) =>
      `<${el.tagName.toLowerCase()}> „${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}“`

    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      if (el.closest('svg, .visually-hidden, [data-testid="konfetti"], [aria-hidden="true"]')) continue
      if (!el.checkVisibility()) continue
      const box = el.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) continue
      if (box.left < -1 || box.right > width + 1) problems.push(`${label(el)} ragt seitlich hinaus`)

      const style = getComputedStyle(el)
      const clips = style.overflowX !== 'visible' && style.overflowX !== 'auto'
      if (clips && !el.matches('input, textarea') && el.scrollWidth > el.clientWidth + 1) {
        problems.push(`${label(el)} ist abgeschnitten`)
      }
      const target = el.matches('button, summary, [role="switch"]') ? (el.closest('label') ?? el) : null
      if (target) {
        const { width: w, height: h } = target.getBoundingClientRect()
        if (w < 47.5 || h < 47.5) problems.push(`${label(el)} ist nur ${Math.round(w)}×${Math.round(h)}px`)
      }
      // Text darf nicht über die eigene Schaltfläche hinauslaufen.
      if (el.matches('button') && el.scrollWidth > el.clientWidth + 2) {
        problems.push(`${label(el)}: Beschriftung passt nicht`)
      }
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim() !== '')
      if (hasText && parseFloat(style.fontSize) < 12) problems.push(`${label(el)} hat zu kleine Schrift`)
    }
    return [...new Set(problems)]
  })
}

/** Jede sichtbare Aktion muss erreichbar sein, notfalls durch Scrollen. */
export async function unreachableActions(page: Page): Promise<Problem[]> {
  return page.evaluate(() => {
    const root = document.querySelector('dialog[open]') ?? document.body
    const problems: string[] = []
    const position = window.scrollY
    for (const el of root.querySelectorAll<HTMLElement>('button, input, textarea, summary')) {
      if (!el.checkVisibility() || el.closest('.visually-hidden')) continue
      el.scrollIntoView({ block: 'center' })
      const box = el.getBoundingClientRect()
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      if (!hit || !(el.contains(hit) || hit.contains(el) || el.closest('label')?.contains(hit))) {
        problems.push(`„${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim()}“ ist verdeckt`)
      }
    }
    window.scrollTo(0, position)
    return problems
  })
}

/** Wartet, bis alle endlichen Übergänge fertig sind. Konfetti darf weiterfallen. */
export async function settled(page: Page) {
  await page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const moving = () =>
      document.getAnimations().some((animation) => {
        const effect = animation.effect as KeyframeEffect | null
        if (effect?.target?.closest('[data-testid="konfetti"]')) return false
        return animation.playState === 'running' && effect?.getComputedTiming().iterations !== Infinity
      })
    const deadline = performance.now() + 2_000
    do {
      await frame()
      await frame()
    } while (moving() && performance.now() < deadline)
  })
}

/** Kontrast, Beschriftungen und Rollen nach WCAG 2.2 AA, gemessen an den echten Farben. */
export async function accessibilityProblems(page: Page): Promise<Problem[]> {
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    // Misst nur die zufällige Scrollposition. Größe und Erreichbarkeit prüfen die Funktionen oben.
    .disableRules(['target-size'])
    .analyze()
  return violations.flatMap(({ id, nodes }) =>
    nodes.map((node) => `${id}: ${node.target.join(' ')} – ${node.failureSummary?.split('\n')[1]?.trim() ?? ''}`),
  )
}

const SHOTS = process.env.SHOTS_DIR

/** Prüft die Ansicht und legt mit `SHOTS_DIR` zusätzlich eine Aufnahme ab. */
export async function inspect(page: Page, view: string, run: string) {
  await settled(page)
  const found = [...(await layoutProblems(page)), ...(await unreachableActions(page))]
  // Farben und Namen hängen nicht vom Browser ab, einmal messen genügt.
  if (run === 'chromium-390x844' || run === 'chromium-320x568') {
    found.push(...(await accessibilityProblems(page)))
  }
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/${run}/${view}.png`, caret: 'initial' })
    const size = page.viewportSize()!
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    if (height > size.height + 8 && !(await page.getByRole('dialog').count())) {
      await page.setViewportSize({ width: size.width, height })
      await page.screenshot({ path: `${SHOTS}/${run}/${view}-ganz.png`, caret: 'initial' })
      await page.setViewportSize(size)
    }
  }
  expect.soft(found, `${view} (${run})`).toEqual([])
}
