import { prepareDatabase } from './lib/database.ts'
import { startServer } from './lib/postgres.ts'

/** npm run setup: Datenbank anlegen, Migrationen ausführen, Beispieldaten einspielen. Mit --neu alles auf Anfang. */
const fresh = process.argv.includes('--neu')
const { server, stop } = await startServer()
try {
  const result = await prepareDatabase(server, 'katalog', { fresh })
  console.log(result === 'neu' ? 'Datenbank angelegt, 60 Bauteile und vier Beispielkonten eingespielt.' : 'Datenbank ist schon da und auf dem neuesten Stand. Zurücksetzen mit: npm run setup -- --neu')
} finally {
  await stop()
}
