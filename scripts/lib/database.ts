import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import { ROOT } from './app.ts'
import type { Server } from './postgres.ts'

export async function withClient<T>(connectionString: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString })
  await client.connect()
  try {
    return await work(client)
  } finally {
    await client.end()
  }
}

/**
 * Vier Rollen, von denen keine die Regeln umgehen darf (NOSUPERUSER, NOBYPASSRLS):
 * katalog_owner gehört alles, sie führt nur Migrationen aus. katalog_app, katalog_auth und katalog_agent gehört nichts.
 */
async function prepareRoles(admin: pg.Client, server: Server): Promise<void> {
  for (const role of ['katalog_owner', 'katalog_app', 'katalog_auth', 'katalog_agent'] as const) {
    const { rowCount } = await admin.query('select 1 from pg_roles where rolname = $1', [role])
    const verb = rowCount ? 'alter' : 'create'
    await admin.query(`${verb} role ${role} login nosuperuser nobypassrls nocreatedb nocreaterole password '${server.secret(role)}'`)
  }
}

/** Legt eine Datenbank samt Tabellen, Regeln und Beispieldaten an. Mit „fresh“ wird eine vorhandene vorher gelöscht. „root“ nimmt beides aus einer Kopie des Projekts. */
export async function prepareDatabase(server: Server, database: string, { fresh, root = ROOT }: { fresh: boolean; root?: string }): Promise<'neu' | 'vorhanden'> {
  const created = await withClient(server.url('postgres', 'postgres'), async admin => {
    await prepareRoles(admin, server)
    if (fresh) await admin.query(`drop database if exists ${database} with (force)`)
    const { rowCount } = await admin.query('select 1 from pg_database where datname = $1', [database])
    if (!rowCount) await admin.query(`create database ${database} owner katalog_owner`)
    // Auch bei einer vorhandenen Datenbank: Kommt mit einem neuen Stand eine Rolle dazu, muss sie hineindürfen.
    await admin.query(`revoke all on database ${database} from public`)
    await admin.query(`grant connect on database ${database} to katalog_app, katalog_auth, katalog_agent`)
    return !rowCount
  })
  await withClient(server.url('katalog_owner', database), owner => migrate(drizzle({ client: owner }), { migrationsFolder: join(root, 'drizzle') }))
  // Nur das Einspielen der Beispieldaten läuft als Superuser, denn für den Eigentümer gelten die Regeln wegen FORCE ebenfalls.
  if (created) {
    const { seed } = (await import(pathToFileURL(join(root, 'src/db/seed.ts')).href)) as typeof import('../../src/db/seed.ts')
    await withClient(server.url('postgres', database), admin => seed(drizzle({ client: admin })))
  }
  return created ? 'neu' : 'vorhanden'
}

/** Was die Anwendung zum Laufen braucht, und mehr bekommt sie nicht zu sehen. */
export const appEnvironment = (server: Server, database: string, port: number): Record<string, string> => ({
  DATABASE_URL: server.url('katalog_app', database),
  DATABASE_AUTH_URL: server.url('katalog_auth', database),
  DATABASE_AGENT_URL: server.url('katalog_agent', database),
  BETTER_AUTH_SECRET: server.secret('better-auth'),
  BETTER_AUTH_URL: `http://localhost:${port}`,
  PORT: String(port),
  NEXT_TELEMETRY_DISABLED: '1',
})
