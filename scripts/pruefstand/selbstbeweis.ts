import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildApp, isBuilt, ROOT } from '../lib/app.ts'
import { appEnvironment } from '../lib/database.ts'
import type { Server } from '../lib/postgres.ts'
import { failuresOf, KIND_LIST, type Kind, type Run } from './arten.ts'
import { EXAMPLE, saveExample } from './beispiel.ts'
import { FAULTS, plant, type Fault } from './fehler.ts'
import { createCopy, currentCommit, projectFiles } from './kopie.ts'
import { captureReference, examine, WORK } from './lauf.ts'

/**
 * Der Selbstbeweis: Ein Fehler nach dem anderen kommt in eine Wegwerf-Kopie, und jedes Mal laufen alle sieben Arten.
 * Vorweg laufen sie einmal ohne Fehler. Schlüge dabei etwas an, wäre der Rest nichts wert.
 */
export interface Finding {
  id: string
  /** Je Art die Namen der Prüfungen, die angeschlagen haben. Leer heißt: nicht bemerkt. */
  found: Record<Kind, string[]>
  seconds: number
}
export interface Proof {
  /** Fingerabdruck von Anwendung, Prüfungen und Fehlern. Passt er nicht mehr, gilt der Beweis einem anderen Stand. */
  state: string
  commit: string
  date: string
  machine: string
  /** Zahl der Prüfungen je Art */
  counts: Record<Kind, number>
  findings: Finding[]
}

const RESULT = join(ROOT, 'nachweis/selbstbeweis.json')
const REFERENCE = join(WORK, 'vorlage-beweis')
const RELEVANT = /^(src|drizzle|tests|agent)\/|^package-lock\.json$|^scripts\/pruefstand\/fehler\.ts$/

export function stateOf(): string {
  const hash = createHash('sha256')
  for (const file of projectFiles().filter(file => RELEVANT.test(file)).sort()) hash.update(`${file}\0`).update(readFileSync(join(ROOT, file)))
  return hash.digest('hex').slice(0, 16)
}
export const readProof = (): Proof | null => (existsSync(RESULT) ? (JSON.parse(readFileSync(RESULT, 'utf8')) as Proof) : null)

const byKind = <T>(value: (kind: Kind) => T) => Object.fromEntries(KIND_LIST.map(kind => [kind, value(kind)])) as Record<Kind, T>

/** Was gerade gebaut in der Kopie liegt: der Name des Fehlers oder „ohne“. Fehler nur in der Datenbank brauchen keinen neuen Bau. */
function buildMarker(copy: string) {
  const file = join(copy, '.next/PRUEFSTAND')
  return {
    read: () => (isBuilt(copy) && existsSync(file) ? readFileSync(file, 'utf8') : ''),
    write: (content: string) => writeFileSync(file, content),
  }
}

export interface ProofOptions {
  server: Server
  machine: string
  /** Nur diese Fehler, auch wenn sie schon ein Ergebnis haben */
  only?: string[]
  /** Alte Ergebnisse verwerfen */
  isFresh?: boolean
  /** Nach so vielen Minuten keinen neuen Fehler mehr anfangen. Der nächste Aufruf macht dort weiter. */
  minutes?: number
  say: (line: string) => void
}

/** Der Zwischenstand liegt nach jedem Fehler in nachweis/selbstbeweis.json. „missed“ zählt, was keine Art bemerkt hat. */
export async function prove({ server, machine, only, isFresh = false, minutes = Number.POSITIVE_INFINITY, say }: ProofOptions): Promise<{ isComplete: boolean; missed: number }> {
  const deadline = performance.now() + minutes * 60_000
  const state = stateOf()
  const copy = createCopy('beweis')
  const marker = buildMarker(copy)
  const env = appEnvironment(server, 'katalog_pruefstand', 3321)
  const build = async (content: string): Promise<void> => {
    if (marker.read() === `${state} ${content}`) return
    if (!(await buildApp({ root: copy, env, log: join(WORK, 'lauf.log') }))) throw new Error(`Der Bau mit „${content}“ ist fehlgeschlagen. Ein Fehler, der nicht baut, beweist nichts.`)
    marker.write(`${state} ${content}`)
  }

  let proof = isFresh ? null : readProof()
  if (proof?.state !== state || !existsSync(REFERENCE)) {
    say('Zuerst einmal ohne Fehler: Da darf nichts anschlagen')
    await build('ohne')
    await captureReference(server, copy, REFERENCE)
    const clean = await examine({ server, root: copy, reference: REFERENCE, isBuilt: true })
    const wrong = clean.checks.filter(({ ok }) => !ok)
    if (wrong.length > 0) throw new Error(`Ohne eingebauten Fehler schlagen ${wrong.length} Prüfungen an, damit ist ein Selbstbeweis nicht möglich:\n${wrong.map(({ kind, name, message }) => `  ${kind}: ${name}\n    ${message}`).join('\n')}`)
    proof = { state, commit: currentCommit(), date: new Date().toISOString(), machine, counts: byKind(kind => clean.checks.filter(check => check.kind === kind).length), findings: proof?.state === state ? proof.findings : [] }
    save(proof)
  }

  const isDone = ({ id }: Fault) => proof.findings.some(finding => finding.id === id)
  const isBuildNeeded = ({ edits }: Fault) => edits.some(({ file }) => !file.startsWith('drizzle/'))
  // Zuerst alle, die nur die Datenbank betreffen: Sie teilen sich den Bau ohne Fehler.
  const open = FAULTS.filter(fault => (only ? only.includes(fault.id) : !isDone(fault))).sort((a, b) => Number(isBuildNeeded(a)) - Number(isBuildNeeded(b)))
  for (const fault of open) {
    if (performance.now() > deadline) break
    const start = performance.now()
    const originals = new Map(fault.edits.map(({ file }) => [file, readFileSync(join(ROOT, file), 'utf8')]))
    let run: Run
    try {
      for (const edit of fault.edits) writeFileSync(join(copy, edit.file), plant(readFileSync(join(copy, edit.file), 'utf8'), edit))
      await build(isBuildNeeded(fault) ? fault.id : 'ohne')
      run = await examine({ server, root: copy, reference: REFERENCE, isBuilt: true })
    } finally {
      for (const [file, content] of originals) writeFileSync(join(copy, file), content)
    }
    const finding: Finding = { id: fault.id, found: byKind(kind => failuresOf(run, kind).map(({ name }) => name)), seconds: Math.round((performance.now() - start) / 1000) }
    proof.findings = FAULTS.flatMap(({ id }) => (id === fault.id ? finding : (proof.findings.find(known => known.id === id) ?? [])))
    save(proof)
    writeFileSync(join(WORK, `fehler-${fault.id}.json`), JSON.stringify(run, null, 2))
    const example = run.checks.find(({ kind, name, ok }) => fault.id === EXAMPLE.fault && kind === EXAMPLE.kind && name === EXAMPLE.view && !ok)
    if (example) await saveExample(example)
    const kinds = KIND_LIST.filter(kind => finding.found[kind].length > 0)
    say(`${kinds.length > 0 ? 'gefunden ' : 'ÜBERSEHEN'}  ${fault.title} (${finding.seconds} s)${kinds.length > 0 ? `\n           ${kinds.map(kind => `${kind} ${finding.found[kind].length}`).join(', ')}` : ''}`)
  }
  return { isComplete: FAULTS.every(isDone), missed: proof.findings.filter(({ found }) => KIND_LIST.every(kind => found[kind].length === 0)).length }
}

function save(proof: Proof): void {
  mkdirSync(join(ROOT, 'nachweis'), { recursive: true })
  writeFileSync(RESULT, `${JSON.stringify(proof, null, 2)}\n`)
}
