// Prüft den Wortschatz mit derselben Normalisierung, die auch im Spiel verwendet wird.
// Aufruf: npm run check:words [Pfad zu einer anderen Wortdatei]
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { validateBank } from '../src/data/validate.ts'

const file = process.argv[2]
  ? resolve(process.argv[2])
  : new URL('../src/data/Impostor-Wortschatz.json', import.meta.url)

let bank
try {
  bank = JSON.parse(readFileSync(file, 'utf8'))
} catch (error) {
  console.error(`Wortschatz nicht lesbar: ${error.message}`)
  process.exit(1)
}

const { problems, counts } = validateBank(bank)
if (problems.length > 0) {
  console.error(`Wortschatz fehlerhaft · ${problems.length} Problem(e)`)
  for (const problem of problems) console.error(`  ✗ ${problem}`)
  process.exit(1)
}

console.log(
  `Wortschatz OK · ${counts.categories} Kategorien · ${counts.words} Wörter · ` +
    `${counts.aliases} Alternativen · ${counts.hints} Tippwörter · ${counts.starters} Starthilfen · ` +
    `${counts.familyWords} im Familienmix`,
)
