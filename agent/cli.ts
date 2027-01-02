import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline/promises'
import { connect } from './catalog.ts'
import { checkDrafts, findReplacement, syncPrices } from './flows.ts'
import { work } from './model.ts'

/**
 * npm run agent -- preise [Datei]      gleicht eine Preisliste ab und schlägt neue Preise vor
 * npm run agent -- entwuerfe           schlägt vollständige Entwürfe zum Einreichen vor
 * npm run agent -- ersatz LI-AC-080-NIR  sucht Ersatz für ein Bauteil, liest nur
 * npm run agent -- frage "…"           freier Auftrag mit einem Sprachmodell
 *
 * Den Schlüssel fragt das Programm ab, oder er steht in KATALOG_ZUGANG. Als Angabe im Befehl geht er absichtlich nicht,
 * denn Befehle bleiben im Verlauf der Eingabe stehen.
 */
const USAGE = 'Aufruf: npm run agent -- preise [Datei] | entwuerfe | ersatz <Nummer> | frage "<Auftrag>"'
const { KATALOG_ADRESSE = 'http://localhost:3210/mcp', KATALOG_ZUGANG, MODELL_ADRESSE, MODELL_NAME = 'standard', MODELL_SCHLUESSEL } = process.env
const [command = '', ...rest] = process.argv.slice(2)

async function readKey(): Promise<string> {
  if (KATALOG_ZUGANG) return KATALOG_ZUGANG
  const prompt = createInterface({ input: process.stdin, output: process.stderr })
  const key = await prompt.question('Schlüssel aus dem Katalog, Seite „Agenten“: ')
  prompt.close()
  return key.trim()
}

async function main(): Promise<void> {
  if (!['preise', 'entwuerfe', 'ersatz', 'frage'].includes(command) || (['ersatz', 'frage'].includes(command) && !rest[0])) throw new Error(USAGE)
  if (command === 'frage' && !MODELL_ADRESSE) throw new Error('Für freie Aufträge bitte MODELL_ADRESSE setzen, zum Beispiel http://127.0.0.1:8090/v1. Die anderen Abläufe brauchen kein Modell.')
  const list = command === 'preise' ? await readFile(rest[0] ?? new URL('./beispiele/preisliste.csv', import.meta.url), 'utf8') : ''

  const catalog = await connect(KATALOG_ADRESSE, await readKey()).catch(error => {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(reason.includes('401') ? 'Der Katalog lässt den Agenten nicht herein: Der Schlüssel ist falsch, abgelaufen oder widerrufen.' : `Keine Verbindung zu ${KATALOG_ADRESSE}. Läuft der Katalog? (${reason})`)
  })
  try {
    console.log(`Verbunden mit ${KATALOG_ADRESSE}, ${catalog.tools.length} Werkzeuge`)
    let proposals: number[] = []
    if (command === 'preise') proposals = await syncPrices(catalog, list, console.log)
    if (command === 'entwuerfe') proposals = await checkDrafts(catalog, console.log)
    if (command === 'ersatz') await findReplacement(catalog, rest[0] ?? '', console.log)
    if (command === 'frage') {
      const result = await work(catalog, { address: MODELL_ADRESSE ?? '', name: MODELL_NAME, key: MODELL_SCHLUESSEL }, rest.join(' '), console.log)
      proposals = result.proposals
      console.log(`\n${result.answer}\n`)
    }
    console.log(proposals.length > 0 ? `${proposals.length === 1 ? 'Ein Vorschlag wartet' : `${proposals.length} Vorschläge warten`} im Katalog unter „Vorschläge“. Geändert ist noch nichts.` : 'Keine Vorschläge angelegt.')
  } finally {
    await catalog.close()
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
