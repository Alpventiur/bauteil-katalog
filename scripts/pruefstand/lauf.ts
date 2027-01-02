import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { buildApp, ROOT, runBrowserTests, runUnitTests, startApp } from '../lib/app.ts'
import { appEnvironment, prepareDatabase } from '../lib/database.ts'
import { startIdentityProvider } from '../lib/identity.ts'
import { freePort, type Server } from '../lib/postgres.ts'
import { startCounter } from './zaehler.ts'
import { KIND_LIST, type Check, type Durations, type Kind, type Measure, type Run } from './arten.ts'

/** Ein voller Durchgang durch alle sieben Arten, im Projekt selbst oder in einer Kopie davon. */
export const WORK = join(ROOT, '.local/pruefstand')
const LOG = join(WORK, 'lauf.log')
const REPORTER = pathToFileURL(join(import.meta.dirname, 'melder.ts')).href
const UNIT_FILES = { regeln: ['tests/eingaben.test.ts', 'tests/agent-eingaben.test.ts'], datenbank: ['tests/datenbank.test.ts', 'tests/agent-datenbank.test.ts'] }
/** Prüft den Prüfstand selbst. In einer Kopie mit eingebautem Fehler schlüge sie immer an und verfälschte das Ergebnis. */
const SELF_TEST = 'tests/pruefstand.test.ts'

/** Der Bericht soll sich weitergeben lassen: ohne Farbcodes und ohne Ordner dieses Rechners. */
const readable = (text: string, root: string): string => stripVTControlCharacters(text).replaceAll(root, '.').replaceAll(ROOT, '.').split('\n').slice(0, 14).join('\n').trim()

const crashed = (kind: Kind): Check => ({ kind, name: 'Der Lauf ist abgebrochen', ok: false, ms: 0, message: 'Einzelheiten in .local/pruefstand/lauf.log' })

async function unitChecks(root: string, kind: 'regeln' | 'datenbank', env: Record<string, string>): Promise<Check[]> {
  const checks: Check[] = []
  const files = kind === 'regeln' && root === ROOT ? [...UNIT_FILES.regeln, SELF_TEST] : UNIT_FILES[kind]
  // Nacheinander, denn beide Dateien der Datenbank arbeiten an denselben Zeilen.
  for (const file of files) {
    const target = join(WORK, 'node-test.jsonl')
    rmSync(target, { force: true })
    await runUnitTests([file], { root, env, log: LOG }, [`--test-reporter=${REPORTER}`, `--test-reporter-destination=${target}`])
    const lines = existsSync(target) ? readFileSync(target, 'utf8').split('\n').filter(Boolean) : []
    for (const line of lines) {
      const { message, ...rest } = JSON.parse(line) as Omit<Check, 'kind'>
      checks.push({ ...rest, kind, message: message && readable(message, root) })
    }
    if (lines.length === 0) checks.push(crashed(kind))
  }
  return checks
}

interface TestResult {
  status: string
  duration: number
  errors: { message?: string }[]
  attachments: { name: string; body?: string; path?: string }[]
}
interface Suite {
  suites?: Suite[]
  specs: { title: string; tags: string[]; tests: { results: TestResult[] }[] }[]
}

function readSuite({ suites = [], specs }: Suite, root: string): Check[] {
  const own = specs.map(({ title, tags, tests }): Check => {
    const result = tests[0]?.results.at(-1)
    const attachments = result?.attachments ?? []
    const image = (suffix: string) => attachments.find(({ name }) => name.endsWith(`-${suffix}.png`))?.path
    const measure = attachments.find(({ name }) => name === 'messwert')?.body
    const ok = result?.status === 'passed'
    return {
      kind: KIND_LIST.find(kind => tags.includes(kind)) ?? 'ablauf',
      name: title,
      ok,
      ms: result?.duration ?? 0,
      message: ok ? undefined : readable(result?.errors.map(({ message }) => message ?? '').join('\n') || 'Nicht gelaufen', root),
      measure: measure ? (JSON.parse(Buffer.from(measure, 'base64').toString()) as Measure) : undefined,
      images: ok || !tags.includes('bilder') ? undefined : { expected: image('expected'), actual: image('actual'), diff: image('diff') },
    }
  })
  return [...own, ...suites.flatMap(suite => readSuite(suite, root))]
}

/** „expected“ sind die Arten, die in diesem Aufruf laufen sollen. Fehlt eine ganz, ist etwas abgebrochen. */
async function browserChecks(root: string, env: Record<string, string>, expected: readonly Kind[], args: string[]): Promise<Check[]> {
  const target = join(WORK, 'playwright.json')
  rmSync(target, { force: true })
  await runBrowserTests([...args, '--reporter=json', `--output=${join(WORK, 'belege', expected[0] ?? 'rest')}`], { root, env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: target }, log: LOG })
  const checks = existsSync(target) ? (JSON.parse(readFileSync(target, 'utf8')) as { suites: Suite[] }).suites.flatMap(suite => readSuite(suite, root)) : []
  return [...checks, ...expected.filter(kind => !checks.some(check => check.kind === kind)).map(crashed)]
}

export interface Examination {
  server: Server
  root?: string
  /** Ordner mit den Vorlagen für Bilder und Tempo aus captureReference */
  reference: string
  /** Schon fertig gebaut? Dann nicht noch einmal. */
  isBuilt?: boolean
  report?: (kind: Kind, checks: Check[], ms: number) => void
}

async function timed<T>(work: () => Promise<T>): Promise<[T, number]> {
  const start = performance.now()
  return [await work(), performance.now() - start]
}

/** Alle sieben Arten nacheinander. Bricht nach einem Fehler nicht ab: Der Bericht soll zeigen, welche Art ihn sieht und welche nicht. */
export async function examine({ server, root = ROOT, reference, isBuilt = false, report }: Examination): Promise<Run> {
  mkdirSync(WORK, { recursive: true })
  const checks: Check[] = []
  const durations: Durations = {}
  const collect = ([found, ms]: [Check[], number], ...kinds: Kind[]) => {
    // Mehrere Arten in einem Aufruf: Die Zeit wird nach der Dauer ihrer Prüfungen aufgeteilt.
    const sum = (list: Check[]) => list.reduce((total, check) => total + check.ms, 0)
    for (const kind of kinds) {
      const own = found.filter(check => check.kind === kind)
      const share = kinds.length === 1 ? ms : (ms * sum(own)) / (sum(found) || 1)
      durations[kind] = Math.round(share)
      checks.push(...own)
      report?.(kind, own, share)
    }
  }

  collect(await timed(() => unitChecks(root, 'regeln', {})), 'regeln')

  const env = appEnvironment(server, 'katalog_pruefstand', await freePort(3321))
  if (!isBuilt) {
    const [built, ms] = await timed(() => buildApp({ root, env, log: LOG }))
    if (!built) throw new Error(`Der Bau ist fehlgeschlagen. Einzelheiten in ${LOG}`)
    durations.bau = Math.round(ms)
  }

  await prepareDatabase(server, 'katalog_pruefstand', { fresh: true, root })
  collect(await timed(() => unitChecks(root, 'datenbank', env)), 'datenbank')

  await withPristineApp(server, root, async appEnv => {
    const withReference = { ...appEnv, PRUEFSTAND_VORLAGE: reference }
    collect(await timed(() => browserChecks(root, withReference, ['bilder'], ['--grep', '@bilder', '--workers=1', '--update-snapshots=none'])), 'bilder')
    collect(await timed(() => browserChecks(root, withReference, ['last'], ['--grep', '@last', '--workers=1'])), 'last')
  })

  const identity = await startIdentityProvider(await freePort(3322), env.BETTER_AUTH_URL ?? '')
  const app = await startApp({ root, env: { ...env, ...identity.env }, log: LOG })
  try {
    const kinds = ['ablauf', 'schnittstelle', 'barrierefrei'] as const
    collect(await timed(() => browserChecks(root, env, kinds, ['--grep-invert', '@bilder|@last'])), ...kinds)
  } finally {
    await app.stop()
    identity.stop()
  }
  return { checks, durations }
}

/** Bilder und Tempo brauchen dieselben Daten wie ihre Vorlage, deshalb eine eigene, unberührte Datenbank. */
async function withPristineApp(server: Server, root: string, work: (env: Record<string, string>) => Promise<void>): Promise<void> {
  const env = appEnvironment(server, 'katalog_bilder', await freePort(3323))
  await prepareDatabase(server, 'katalog_bilder', { fresh: true, root })
  const counter = await startCounter(env.DATABASE_URL ?? '')
  const app = await startApp({ root, env: { ...env, DATABASE_URL: counter.databaseUrl }, log: LOG })
  try {
    await work({ ...env, PRUEFSTAND_ZAEHLER: counter.counterUrl })
  } finally {
    await app.stop()
    counter.stop()
  }
}

/** Nimmt Bilder und Tempo der fertig gebauten Fassung in „root“ als Vorlage auf. Die Prüfungen dazu sind immer die heutigen. */
export async function captureReference(server: Server, root: string, reference: string): Promise<void> {
  rmSync(reference, { recursive: true, force: true })
  mkdirSync(reference, { recursive: true })
  await withPristineApp(server, root, async appEnv => {
    const env = { ...appEnv, PRUEFSTAND_VORLAGE: reference, PRUEFSTAND_MODUS: 'vorlage' }
    await browserChecks(ROOT, env, ['bilder'], ['--grep', '@bilder', '--workers=1', '--update-snapshots=all'])
    await browserChecks(ROOT, env, ['last'], ['--grep', '@tempo', '--workers=1'])
  })
}
