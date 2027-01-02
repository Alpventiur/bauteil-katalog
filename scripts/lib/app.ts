import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { closeSync, existsSync, mkdirSync, openSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

/** Programme des Projekts starten: bauen, als Server laufen lassen, Prüfungen ausführen. Wo es heißt „root“, geht auch eine Kopie des Projekts. */
export const ROOT = resolve(import.meta.dirname, '../..')
const NEXT = 'node_modules/next/dist/bin/next'
const PLAYWRIGHT = 'node_modules/@playwright/test/cli.js'

interface RunOptions {
  root?: string
  env?: Record<string, string>
  /** Datei für die Ausgabe. Ohne sie erscheint alles im Fenster. */
  log?: string
}

const openLog = (log: string): number => {
  mkdirSync(dirname(log), { recursive: true })
  return openSync(log, 'a')
}

/** Nicht spawnSync: Der Testanbieter läuft in diesem Prozess und muss währenddessen antworten. Liefert, ob es geklappt hat. */
export async function runNode(args: string[], { root = ROOT, env = {}, log }: RunOptions = {}): Promise<boolean> {
  const output = log ? openLog(log) : 'inherit'
  const [status] = await once(spawn(process.execPath, args, { cwd: root, stdio: ['ignore', output, output], windowsHide: true, env: { ...process.env, ...env } }), 'exit')
  if (typeof output === 'number') closeSync(output)
  return status === 0
}

export const runUnitTests = (files: string[], options: RunOptions = {}, reporter: string[] = []): Promise<boolean> => runNode(['--test', ...reporter, ...files], options)
export const runBrowserTests = (args: string[], options: RunOptions = {}): Promise<boolean> => runNode([PLAYWRIGHT, 'test', ...args], options)
export const buildApp = (options: RunOptions = {}): Promise<boolean> => runNode([NEXT, 'build'], options)
export const isBuilt = (root = ROOT): boolean => existsSync(join(root, '.next/BUILD_ID'))

/** Startet die fertig gebaute Fassung und wartet, bis sie antwortet. „stop“ beendet sie wieder. */
export async function startApp({ root = ROOT, env = {}, log = join(ROOT, '.local/server.log') }: RunOptions = {}): Promise<{ url: string; stop: () => Promise<void> }> {
  const { PORT: port = '3210', BETTER_AUTH_URL: url = `http://localhost:${port}` } = env
  const output = openLog(log)
  const app = spawn(process.execPath, [NEXT, 'start', '-p', port, '-H', '127.0.0.1'], { cwd: root, stdio: ['ignore', output, output], windowsHide: true, env: { ...process.env, ...env } })
  closeSync(output)
  const ended = once(app, 'exit')
  const stop = async () => {
    app.kill()
    await ended
  }
  for (const deadline = Date.now() + 30_000; Date.now() < deadline && app.exitCode === null; await new Promise(done => setTimeout(done, 150))) {
    if (await fetch(`${url}/anmelden`).then(({ ok }) => ok, () => false)) return { url, stop }
  }
  await stop()
  throw new Error(`Die Anwendung antwortet nicht. Einzelheiten in ${log}`)
}
