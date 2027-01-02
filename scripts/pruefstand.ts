import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, platform } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { buildApp, ROOT } from './lib/app.ts'
import { appEnvironment } from './lib/database.ts'
import { startServer, type Server } from './lib/postgres.ts'
import { KINDS, type Run } from './pruefstand/arten.ts'
import { readExample } from './pruefstand/beispiel.ts'
import { isFailure, renderReport, type Meta } from './pruefstand/bericht.ts'
import { createCopy, currentCommit, isAppChanged, resolveRef } from './pruefstand/kopie.ts'
import { captureReference, examine, WORK } from './pruefstand/lauf.ts'
import { prove, readProof, stateOf } from './pruefstand/selbstbeweis.ts'

/**
 * npm run pruefstand: alle sieben Arten von Prüfungen und ein Bericht als HTML-Seite (pruefbericht.html).
 *   --vorlage=<Stand>  womit Bilder und Tempo verglichen werden, sonst der letzte Commit
 *   --streng           auch eine Abweichung im Bild gilt als nicht bestanden
 * npm run pruefstand:beweis: der Selbstbeweis mit absichtlichen Fehlern in einer Wegwerf-Kopie, dauert 20 bis 30 Minuten.
 *   --nur=<Fehler,…>   nur diese, auch wenn es schon ein Ergebnis gibt
 *   --minuten=<Zahl>   danach keinen neuen Fehler mehr anfangen, der nächste Aufruf macht dort weiter
 *   --neu              alte Ergebnisse verwerfen und von vorn beginnen
 */
const { values: options } = parseArgs({
  options: {
    selbstbeweis: { type: 'boolean', default: false },
    nur: { type: 'string' },
    neu: { type: 'boolean', default: false },
    minuten: { type: 'string' },
    vorlage: { type: 'string', default: 'HEAD' },
    streng: { type: 'boolean', default: false },
  },
})
const LOG = join(WORK, 'lauf.log')
const LAST_RUN = join(WORK, 'letzter-lauf.json')
const REPORT = 'pruefbericht.html'
const machine = `${platform() === 'win32' ? 'Windows' : platform() === 'linux' ? 'Linux' : platform()}, ${cpus()[0]?.model.replace(/ \d+-Core Processor/, '').trim() || 'unbekannter Prozessor'}`

/** Der letzte Durchgang liegt als Datei daneben. So steht auch nach einem Selbstbeweis gleich alles im Bericht. */
function writeReport(run: Run, meta: Meta): void {
  const proof = readProof()
  writeFileSync(join(ROOT, REPORT), renderReport({ run, meta, proof, isProofCurrent: proof?.state === stateOf(), example: readExample() }))
  console.log(`\nBericht: ${REPORT}`)
}

async function runAll(server: Server): Promise<void> {
  const start = performance.now()
  const reference = join(WORK, 'vorlage')
  const env = appEnvironment(server, 'katalog_bilder', 3321)
  const build = async (what: string, root?: string) => {
    if (!(await buildApp({ root, env, log: LOG }))) throw new Error(`${what} ließ sich nicht bauen. Einzelheiten in ${LOG}`)
  }
  const ref = resolveRef(options.vorlage)
  const isChanged = ref !== null && isAppChanged(ref)
  console.log(isChanged ? `Vorlage für Bilder und Tempo: Stand ${ref}\n` : 'Vorlage für Bilder und Tempo: derselbe Bau, an der Anwendung ist nichts geändert\n')
  // Lässt sich der frühere Stand nicht mehr bauen oder starten, fehlt nur die Vorlage. Alle anderen Prüfungen laufen trotzdem.
  const problem = isChanged && (await (async () => {
    const copy = createCopy('vorlage', ref)
    await build('Die Vorlage', copy)
    await captureReference(server, copy, reference)
  })().then(() => undefined, (error: Error) => error.message))
  if (problem) console.log(`Ohne Vorlage: ${problem}\n`)
  await build('Die Anwendung')
  if (!isChanged || problem) await captureReference(server, ROOT, reference)

  const run = await examine({
    server,
    reference,
    isBuilt: true,
    report: (kind, checks, ms) => {
      const bad = checks.filter(({ ok }) => !ok)
      const word = bad.length === 0 ? 'bestanden' : bad.some(isFailure) ? 'FEHLER' : 'ansehen'
      console.log(`${word.padEnd(10)} ${KINDS[kind].label.padEnd(17)} ${String(checks.length - bad.length).padStart(2)} von ${checks.length} in ${Math.max(1, Math.round(ms / 1000))} s`)
      for (const { name, message } of bad) console.log(`           ${name}${kind === 'bilder' ? '' : `\n             ${message?.replaceAll('\n', '\n             ')}`}`)
    },
  })
  const meta: Meta = { commit: currentCommit(), date: new Date(), machine, seconds: Math.round((performance.now() - start) / 1000), reference: { commit: ref ?? 'ohne', isSameBuild: !isChanged || Boolean(problem), problem: problem || undefined } }
  writeFileSync(LAST_RUN, JSON.stringify({ run, meta }))
  writeReport(run, meta)
  const changed = run.checks.filter(({ kind, ok }) => kind === 'bilder' && !ok).length
  if (changed > 0) console.log(`${changed} Ansichten sehen anders aus als in der Vorlage. Ob das gewollt ist, zeigt ein Blick in den Bericht.`)
  if (run.checks.some(check => isFailure(check) || (options.streng && !check.ok))) process.exitCode = 1
}

const { server, stop } = await startServer()
try {
  mkdirSync(WORK, { recursive: true })
  rmSync(LOG, { force: true })
  if (options.selbstbeweis) {
    const { isComplete, missed } = await prove({ server, machine, only: options.nur?.split(','), isFresh: options.neu, minutes: options.minuten ? Number(options.minuten) : undefined, say: console.log })
    console.log(isComplete ? '\nDer Selbstbeweis ist vollständig.' : '\nNoch nicht alle Fehler sind durch. Derselbe Befehl macht beim nächsten weiter.')
    if (missed > 0) {
      console.log(`${missed} absichtliche Fehler hat keine Prüfung bemerkt.`)
      process.exitCode = 1
    }
    if (existsSync(LAST_RUN)) {
      const { run, meta } = JSON.parse(readFileSync(LAST_RUN, 'utf8')) as { run: Run; meta: Meta }
      writeReport(run, { ...meta, date: new Date(meta.date) })
    }
  } else await runAll(server)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await stop()
}
