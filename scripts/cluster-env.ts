import { appEnvironment } from './lib/database.ts'
import { startServer } from './lib/postgres.ts'

/**
 * Schreibt die Zugänge für einen Cluster als Zeilen NAME=WERT, passend für „kubectl create secret --from-env-file“.
 *   node scripts/cluster-env.ts app https://katalog.example     was die Anwendung bekommt: nur ihre drei schwachen Rollen
 *   node scripts/cluster-env.ts setup                           was nur die Einrichtung der Datenbank bekommt
 * Nötig sind DATABASE_ADMIN_URL und KATALOG_SCHLUESSEL. Aus dem Schlüssel entstehen alle Passwörter, er selbst bleibt bei der Einrichtung.
 */
const { DATABASE_ADMIN_URL, KATALOG_SCHLUESSEL } = process.env
if (!DATABASE_ADMIN_URL || !KATALOG_SCHLUESSEL) throw new Error('Bitte DATABASE_ADMIN_URL und KATALOG_SCHLUESSEL setzen')
const [target, address] = process.argv.slice(2)
if (target !== 'setup' && !(target === 'app' && address)) throw new Error('Aufruf: cluster-env.ts setup | app <Adresse>')

const { server } = await startServer()
const values = target === 'setup' ? { DATABASE_ADMIN_URL, KATALOG_SCHLUESSEL } : { ...appEnvironment(server, 'katalog', 3210), BETTER_AUTH_URL: address }
console.log(Object.entries(values).map(([name, value]) => `${name}=${value}`).join('\n'))
