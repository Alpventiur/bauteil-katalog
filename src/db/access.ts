import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { Access } from '../lib/roles.ts'

export type Database = NodePgDatabase
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/**
 * Der einzige Weg der Anwendung an die Katalogdaten.
 *
 * Öffnet eine Transaktion und sagt der Datenbank, wer zugreift. Das „true“ heißt „nur bis zum Ende dieser Transaktion“.
 * Danach ist die Verbindung wieder namenlos, der nächste Nutzer aus dem Vorrat erbt also nichts.
 *
 * Für einen Agenten nennt die Anwendung nur den Hashwert seines Zugangs. Person und Rolle ermittelt die Datenbank daraus selbst
 * (drizzle/0008_agent_person.sql), eine hier behauptete Rolle wäre ihr egal.
 */
export function withAccess<T>(db: Database, access: Access, work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async tx => {
    await tx.execute(sql`select
      set_config('app.role', ${access.agent ? '' : access.role}, true),
      set_config('app.user_id', ${access.agent ? '' : (access.userId ?? '')}, true),
      set_config('app.workgroup_id', ${access.agent ? '' : (access.workgroupId?.toString() ?? '')}, true),
      set_config('app.agent_key', ${access.agent?.keyHash ?? ''}, true)`)
    return work(tx)
  })
}
