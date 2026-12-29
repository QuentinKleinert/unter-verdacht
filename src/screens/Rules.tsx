import { ChevronDown } from 'lucide-react'
import { PublicBar, Screen } from '../components/Screen.tsx'
import { Dialog } from '../components/Dialog.tsx'
import { Button } from '../components/ui.tsx'
import { useGame } from '../game-context.ts'
import { POINTS } from '../game/scoring.ts'
import { listenRule } from '../game/setup.ts'
import type { TalkMode } from '../game/types.ts'
import styles from './Rules.module.css'

const votingRules: [string, string][] = [
  [
    'Stimmt geheim ab.',
    'Alle wählen Verdächtige und tippen ein Wort: die Impostoren ihre Lösung, die Crew ein Tarnwort. So merkt niemand, wer gerade rät.',
  ],
  [
    'Deckt auf.',
    'Die Crew gewinnt, wenn alle Impostoren enttarnt sind und keiner das Wort errät. Sonst gewinnen die Impostoren.',
  ],
]

/** „Nur Karten“: Die App stimmt nicht ab und zählt nichts. */
const tableRules: [string, string][] = [
  ['Entscheidet am Tisch.', 'Zeigt zum Beispiel alle gleichzeitig auf die Person, die ihr verdächtigt.'],
  [
    'Weiter geht’s.',
    'Startet gleich die nächste Runde oder lasst euch erst den Impostor und dann das Wort zeigen.',
  ],
]

export function RulesContent({ talk, inRound }: { talk: TalkMode; inRound: boolean }) {
  const { dispatch } = useGame()
  const rules: [string, string][] = [
    ['Schau geheim nach.', 'Die Crew sieht das Wort. Als Impostor musst du es herausfinden.'],
    ['Sag ein Wort.', 'Reihum nennt jeder eine passende Assoziation. Verrate die Lösung nicht.'],
    ['Hör genau hin.', listenRule(talk)],
    ...(talk.kind === 'cards' ? tableRules : votingRules),
  ]
  return (
    <div className={styles.rules}>
      <ol className={styles.list}>
        {rules.map(([lead, text], i) => (
          <li key={lead}>
            <span className={styles.number} aria-hidden="true">
              {i + 1}
            </span>
            <p>
              <strong>{lead}</strong> {text}
            </p>
          </li>
        ))}
      </ol>

      <details className={styles.details}>
        <summary>
          Was darf ich sagen? <ChevronDown size={20} aria-hidden="true" />
        </summary>
        <div className={styles.text}>
          <p>
            Pro Umlauf genau ein neues Wort. Zusammengesetzte Wörter zählen als eines. Nichts, was in
            dieser Runde schon gefallen ist.
          </p>
          <p>
            Nicht erlaubt sind Sätze, Pantomime, Buchstabieren, Anfangsbuchstaben, Übersetzungen, Reime
            und Teile der Lösung. Wer sich verspricht, korrigiert sich sofort.
          </p>
          <p>
            {talk.kind === 'cards'
              ? 'Ist die Lösung doch gefallen, startet ihr einfach die nächste Runde.'
              : 'Ist die Lösung doch gefallen, ersetzt ihr die Runde über das Menü.'}
          </p>
        </div>
      </details>

      {talk.kind !== 'cards' && (
        <details className={styles.details}>
          <summary>
            Wie zählen die Punkte? <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <table className={styles.points}>
            <thead>
              <tr>
                <th scope="col">Rolle</th>
                <th scope="col">Dafür gibt es Punkte</th>
                <th scope="col">Punkte</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Crew</td>
                <td>Du verdächtigst alle Impostoren</td>
                <td>+{POINTS.crewAllSuspectsRight}</td>
              </tr>
              <tr>
                <td>Crew</td>
                <td>Du verdächtigst mindestens einen, aber nicht alle</td>
                <td>+{POINTS.crewSomeSuspectsRight}</td>
              </tr>
              <tr>
                <td>Crew</td>
                <td>Die Crew gewinnt, für jedes Crewmitglied zusätzlich</td>
                <td>+{POINTS.crewTeamWin}</td>
              </tr>
              <tr>
                <td>Impostor</td>
                <td>Du bleibst unentdeckt</td>
                <td>+{POINTS.impostorUndetected}</td>
              </tr>
              <tr>
                <td>Impostor</td>
                <td>Du errätst das Wort</td>
                <td>+{POINTS.impostorSolvedWord}</td>
              </tr>
            </tbody>
          </table>
          <div className={styles.text}>
            <p>
              Enttarnt ist nur, wer eindeutig die meisten Stimmen hat. Ein Gleichstand um den letzten Platz
              rettet alle, die dort gleichauf liegen.
            </p>
          </div>
        </details>
      )}

      {!inRound && (
        <details
          className={styles.details}
          onToggle={(event) => {
            if (event.currentTarget.open) dispatch({ type: 'EXAMPLE_SEEN' })
          }}
        >
          <summary>
            Eine Runde zum Vorlesen <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <Example talk={talk} />
        </details>
      )}
    </div>
  )
}

function Example({ talk }: { talk: TalkMode }) {
  const laps = [
    {
      label: 'Hinweisrunde 1, ab Cem',
      words: ['Cem: Knabbern', 'Dana: Dunkel', 'Emil: Tüte', 'Anna: Salz', 'Ben: Rascheln'],
    },
    {
      label: 'Hinweisrunde 2, ab Dana',
      words: ['Dana: Film', 'Emil: Süß', 'Anna: Sofa', 'Ben: Eimer', 'Cem: Butter'],
    },
  ]
  return (
    <div className={styles.text}>
      <p>
        Anna, Ben, Cem, Dana und Emil sitzen im Kreis. Die Crew sieht <strong>Popcorn</strong>. Cem ist
        der Impostor und muss anfangen. Nur er sieht die Starthilfe „Am Boden bleiben oft harte Reste.“
        Er sagt vorsichtig „Knabbern“.
      </p>
      {laps.map(({ label, words }) => (
        <div key={label}>
          <p>
            <strong>{label}</strong>
          </p>
          <ol className={styles.words}>
            {words.map((word) => (
              <li key={word}>{word}</li>
            ))}
          </ol>
        </div>
      ))}
      <p>
        {talk.kind === 'cards'
          ? 'Die Gruppe diskutiert kurz und zeigt gemeinsam auf Cem. Zu Recht. Cem darf das Wort noch raten und sagt „Chips“. Knapp daneben, die Crew gewinnt.'
          : 'Die Gruppe diskutiert kurz. Anna, Ben und Emil verdächtigen Cem. Cem und Dana wählen Ben. Cem tippt heimlich „Chips“. Die Crew gewinnt. Hätte Cem „Popcorn“ getippt, hätte er die Runde trotz Enttarnung gerettet.'}
      </p>
    </div>
  )
}

export function RulesDialog({ onClose }: { onClose: () => void }) {
  const { state } = useGame()
  const inRound = state.round !== null
  return (
    <Dialog
      title={inRound ? 'Regeln' : 'So geht’s'}
      onClose={onClose}
      size="tall"
      footer={
        <Button variant="primary" wide onClick={onClose}>
          Verstanden
        </Button>
      }
    >
      <RulesContent talk={state.round?.deal.settings.talk ?? state.settings.talk} inRound={inRound} />
    </Dialog>
  )
}

/** Einmalige, überspringbare Regelseite vor der ersten Runde. */
export function RulesIntro({ onContinue, onBack }: { onContinue: () => void; onBack: () => void }) {
  const { state } = useGame()
  return (
    <Screen
      step="regeln"
      topbar={<PublicBar />}
      heading="So geht’s"
      actions={
        <>
          <Button variant="primary" wide onClick={onContinue}>
            Karten austeilen
          </Button>
          <Button variant="quiet" wide onClick={onBack}>
            Zurück zur Lobby
          </Button>
        </>
      }
    >
      <RulesContent talk={state.settings.talk} inRound={false} />
    </Screen>
  )
}
