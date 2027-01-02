import 'server-only'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import type { Access } from '@/lib/roles.ts'

/**
 * Drei getrennte Zugänge zur selben Datenbank:
 * Der Katalog läuft über katalog_app (Zugriffsregeln), die Anmeldung über katalog_auth (nur Konten und Sitzungen)
 * und der MCP-Anschluss über katalog_agent (dieselben Regeln beim Lesen, schreiben nur Vorschläge und Protokoll).
 */
const pools = globalThis as typeof globalThis & { katalogPools?: Record<string, pg.Pool> }

function connect(variable: 'DATABASE_URL' | 'DATABASE_AUTH_URL' | 'DATABASE_AGENT_URL') {
  // Beim Entwickeln lädt Next.js Dateien neu. Ohne diesen Speicher ginge jedes Mal ein weiterer Vorrat an Verbindungen auf.
  const known = (pools.katalogPools ??= {})
  const pool = (known[variable] ??= new pg.Pool({ connectionString: process.env[variable], max: 10 }))
  return drizzle({ client: pool })
}

export const db = connect('DATABASE_URL')
export const authDb = connect('DATABASE_AUTH_URL')
export const agentDb = connect('DATABASE_AGENT_URL')

/** Ein Agent kommt nie an die Verbindung der Oberfläche, auch wenn er dieselbe Abfrage aus src/server/parts.ts benutzt. */
export const dbFor = (access: Access) => (access.agent ? agentDb : db)
