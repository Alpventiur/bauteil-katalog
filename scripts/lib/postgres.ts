import { spawnSync } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'

/**
 * Echtes PostgreSQL aus dem npm-Paket embedded-postgres, nur für Entwicklung und zum Ausprobieren.
 * Alles liegt in .local/ und lauscht nur auf 127.0.0.1. Die Passwörter entstehen beim ersten Start zufällig.
 */
const LOCAL = resolve(import.meta.dirname, '../../.local')
const DATA = join(LOCAL, 'postgres')
const KEY = join(LOCAL, 'schluessel')
const LOG = join(LOCAL, 'postgres.log')
const WANTED_PORT = 54_329

/** Fünf Zugänge mit getrennten Rechten. „postgres“ richtet nur ein, die Anwendung kennt nur die letzten drei. */
export type DatabaseUser = 'postgres' | 'katalog_owner' | 'katalog_app' | 'katalog_auth' | 'katalog_agent'

export interface Server {
  url: (user: DatabaseUser, database: string) => string
  secret: (purpose: string) => string
}

interface Binaries {
  initdb: string
  pg_ctl: string
}

async function binaries(): Promise<Binaries> {
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    throw new Error('Die mitgelieferte Datenbank ist hier nur für Windows (x64) eingerichtet. Auf anderen Systemen DATABASE_ADMIN_URL auf ein eigenes PostgreSQL 18 setzen, siehe README.')
  }
  // Als Variable, weil das Paket nur unter Windows installiert ist: Sonst scheitert der Typcheck unter Linux.
  const windowsPackage: string = '@embedded-postgres/windows-x64'
  return (await import(windowsPackage)) as Binaries
}

/** Im Cluster kommt der Schlüssel aus einem Secret, sonst entsteht er beim ersten Start. */
function key(): string {
  if (process.env.KATALOG_SCHLUESSEL) return process.env.KATALOG_SCHLUESSEL
  if (!existsSync(KEY)) {
    mkdirSync(LOCAL, { recursive: true })
    writeFileSync(KEY, randomBytes(32).toString('hex'), { mode: 0o600 })
  }
  return readFileSync(KEY, 'utf8').trim()
}

const secret = (purpose: string): string => createHmac('sha256', key()).update(purpose).digest('hex')

const localServer = (port: number): Server => ({
  url: (user, database) => `postgres://${user}:${secret(user)}@127.0.0.1:${port}/${database}`,
  secret,
})

/** Ein eigenes PostgreSQL statt des mitgelieferten, zum Beispiel in der CI. */
function externalServer(adminUrl: string): Server {
  return {
    secret,
    url: (user, database) => {
      const url = new URL(adminUrl)
      url.pathname = `/${database}`
      if (user !== 'postgres') {
        url.username = user
        url.password = secret(user)
      }
      return url.toString()
    },
  }
}

export async function freePort(wanted = 0): Promise<number> {
  const listen = (port: number): Promise<number | undefined> =>
    new Promise(done => {
      const probe = createServer()
      probe.on('error', () => done(undefined))
      probe.listen(port, '127.0.0.1', () => {
        const found = (probe.address() as AddressInfo).port
        probe.close(() => done(found))
      })
    })
  const port = (await listen(wanted)) ?? (await listen(0))
  if (port === undefined) throw new Error('Kein freier Port gefunden')
  return port
}

/** Der Port steht in einer Datei, die PostgreSQL selbst schreibt und beim Beenden löscht. */
function runningPort(): number | undefined {
  const file = join(DATA, 'postmaster.pid')
  const port = existsSync(file) ? Number(readFileSync(file, 'utf8').split('\n')[3]) : Number.NaN
  return port > 0 ? port : undefined
}

async function isRunning(): Promise<boolean> {
  if (!existsSync(join(DATA, 'postmaster.pid'))) return false
  const { pg_ctl } = await binaries()
  return spawnSync(pg_ctl, ['-D', DATA, 'status'], { windowsHide: true }).status === 0
}

async function createCluster(): Promise<void> {
  const { initdb } = await binaries()
  mkdirSync(LOCAL, { recursive: true })
  const passwordFile = join(LOCAL, 'initdb.tmp')
  writeFileSync(passwordFile, secret('postgres'), { mode: 0o600 })
  const args = ['-D', DATA, '-U', 'postgres', '-A', 'scram-sha-256', `--pwfile=${passwordFile}`, '-E', 'UTF8', '--locale=C', '--locale-provider=builtin', '--builtin-locale=C.UTF-8', '--no-instructions']
  const result = spawnSync(initdb, args, { encoding: 'utf8', windowsHide: true })
  rmSync(passwordFile, { force: true })
  if (result.status !== 0) throw new Error(`Die Datenbank ließ sich nicht anlegen:\n${result.stderr || String(result.error)}`)
}

/** Startet die Datenbank, falls sie nicht schon läuft. „stop“ beendet nur, was dieser Aufruf gestartet hat. */
export async function startServer(): Promise<{ server: Server; stop: () => Promise<void> }> {
  const external = process.env.DATABASE_ADMIN_URL
  if (external) return { server: externalServer(external), stop: async () => undefined }

  if (await isRunning()) {
    const port = runningPort()
    if (port) return { server: localServer(port), stop: async () => undefined }
  }
  if (!existsSync(join(DATA, 'PG_VERSION'))) await createCluster()
  const port = await freePort(WANTED_PORT)
  const { pg_ctl } = await binaries()
  const options = ['-p', String(port), '-c', 'listen_addresses=127.0.0.1', '-c', 'unix_socket_directories=', '-c', 'lc_messages=C'].join(' ')
  // „ignore“ ist wichtig: Sonst hält der Datenbankserver die Ausgabe dieses Fensters für immer offen.
  const result = spawnSync(pg_ctl, ['-D', DATA, '-l', LOG, '-o', options, '-w', 'start'], { stdio: 'ignore', windowsHide: true })
  if (result.status !== 0) throw new Error(`PostgreSQL startet nicht. Einzelheiten in ${LOG}`)
  return { server: localServer(port), stop: stopServer }
}

export async function stopServer(): Promise<void> {
  if (!(await isRunning())) return
  const { pg_ctl } = await binaries()
  const result = spawnSync(pg_ctl, ['-D', DATA, '-m', 'fast', '-w', 'stop'], { stdio: 'ignore', windowsHide: true })
  if (result.status !== 0) throw new Error('PostgreSQL ließ sich nicht beenden')
}
