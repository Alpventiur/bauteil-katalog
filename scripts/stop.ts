import { stopServer } from './lib/postgres.ts'

/** npm run stop: beendet die lokale Datenbank, falls ein Fenster geschlossen wurde, statt mit Strg+C zu beenden. */
await stopServer()
console.log('Die lokale Datenbank ist beendet.')
