import { join } from 'node:path'
import { buildApp, isBuilt, ROOT, runBrowserTests, runUnitTests, startApp } from './lib/app.ts'
import { appEnvironment, prepareDatabase } from './lib/database.ts'
import { startIdentityProvider } from './lib/identity.ts'
import { freePort, startServer } from './lib/postgres.ts'

/**
 * npm test: Prüfungen der Eingaben, an der Datenbank und im Browser, mit eigener frischer Datenbank neben der vorhandenen.
 * npm run test:db und npm run test:browser führen nur einen Teil aus, npm run test:unit braucht gar keine Datenbank.
 * Bildvergleich, Last und Bericht gehören zu npm run pruefstand.
 */
const DATABASE = 'katalog_test'
const [part = 'alles', ...rest] = process.argv.slice(2)

const check = async (what: string, run: Promise<boolean>): Promise<void> => {
  if (!(await run)) throw new Error(`Nicht bestanden: ${what}`)
}

const { server, stop } = await startServer()
try {
  const env = appEnvironment(server, DATABASE, await freePort(3311))
  await prepareDatabase(server, DATABASE, { fresh: true })
  if (part === 'alles') await check('Eingaben', runUnitTests(['tests/eingaben.test.ts', 'tests/agent-eingaben.test.ts', 'tests/pruefstand.test.ts']))
  if (part !== 'browser') {
    await check('Datenbank', runUnitTests(['tests/datenbank.test.ts'], { env }))
    await check('Datenbank, Agenten', runUnitTests(['tests/agent-datenbank.test.ts'], { env }))
  }
  if (part !== 'db') {
    // Geprüft wird die fertig gebaute Fassung, nicht der Entwicklungsserver.
    if (!process.env.OHNE_BAU || !isBuilt()) await check('Bau', buildApp({ env }))
    const identity = await startIdentityProvider(await freePort(3312), env.BETTER_AUTH_URL ?? '')
    const app = await startApp({ env: { ...env, ...identity.env }, log: join(ROOT, '.local/server.log') })
    try {
      await check('Browser', runBrowserTests(['--grep-invert', '@bilder|@last', ...rest], { env }))
    } finally {
      await app.stop()
      identity.stop()
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await stop()
}
