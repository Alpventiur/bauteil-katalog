import { sql } from 'drizzle-orm'
import { db } from '@/db/client.ts'

/**
 * Für den Betrieb: Kann die Anwendung gerade Anfragen annehmen? Kubernetes schickt erst dann Besucher hierher.
 * Ohne gesetzte Rolle liefert die Abfrage nie Daten. Sie scheitert aber, solange Datenbank oder Tabellen fehlen.
 */
export async function GET(): Promise<Response> {
  const isReady = await db.execute(sql`select from katalog.workgroup`).then(() => true, () => false)
  return Response.json({ bereit: isReady }, { status: isReady ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
}
