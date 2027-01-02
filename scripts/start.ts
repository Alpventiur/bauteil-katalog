import { spawn, spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { appEnvironment, prepareDatabase } from './lib/database.ts'
import { startIdentityProvider } from './lib/identity.ts'
import { freePort, startServer } from './lib/postgres.ts'

/**
 * npm run dev: Entwicklung, Änderungen am Code erscheinen sofort.
 * npm start: fertig gebaute Fassung, wie sie auf einem Server liefe.
 * Beide starten die Datenbank und den Testanbieter für OpenID Connect mit und beenden sie bei Strg+C wieder.
 * Steht OIDC_DISCOVERY_URL schon in der Umgebung, gilt der Anbieter von dort.
 */
const isDevelopment = process.argv[2] === 'dev'
const ROOT = resolve(import.meta.dirname, '..')
const NEXT = join(ROOT, 'node_modules/next/dist/bin/next')

const { server, stop } = await startServer()
try {
  await prepareDatabase(server, 'katalog', { fresh: false })
  const port = await freePort(3210)
  const env = { ...process.env, ...appEnvironment(server, 'katalog', port) }
  if (!isDevelopment && spawnSync(process.execPath, [NEXT, 'build'], { cwd: ROOT, stdio: 'inherit', env }).status !== 0) throw new Error('Der Bau ist fehlgeschlagen')

  const identity = process.env.OIDC_DISCOVERY_URL ? null : await startIdentityProvider(await freePort(port + 1), `http://localhost:${port}`)
  const next = spawn(process.execPath, [NEXT, isDevelopment ? 'dev' : 'start', '-p', String(port), '-H', '127.0.0.1'], { cwd: ROOT, stdio: 'inherit', env: { ...env, ...identity?.env } })
  // Strg+C erreicht auch Next.js. Dieses Skript wartet nur ab, bis es fertig ist, und beendet danach die Datenbank.
  process.on('SIGINT', () => undefined)
  process.on('SIGTERM', () => next.kill())
  console.log(`\nBauteil-Katalog: http://localhost:${port}   Beenden mit Strg+C\n`)
  await new Promise(done => next.on('exit', done))
  identity?.stop()
} finally {
  await stop()
}
