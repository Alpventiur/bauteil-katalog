import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { withAccess } from '@/db/access.ts'
import { agentAccess, agentLog } from '@/db/agent-schema.ts'
import { agentDb, db } from '@/db/client.ts'
import { member } from '@/db/schema.ts'
import { GUEST, type Access, type Role } from '@/lib/roles.ts'
import type { Editor } from './part-writes.ts'

/** Zugänge für Agenten: anlegen, widerrufen, erkennen. Den Schlüssel selbst sieht nur, wer ihn anlegt, und nur einmal. */
export const LIFETIMES = [7, 30, 90] as const
export const LOG_SHOWN = 50

const KEY_PATTERN = /^katalog_[\w-]{43}$/
/**
 * SHA-256 ohne Salz genügt hier, anders als bei Passwörtern: Der Schlüssel besteht aus 256 zufälligen Bit, den errät niemand.
 * Dafür lässt sich ein Zugang mit einer einzigen Abfrage finden.
 */
const hashKey = (key: string): string => createHash('sha256').update(key).digest('hex')

export async function createAgentKey(access: Editor, label: string, days: number): Promise<string> {
  const key = `katalog_${randomBytes(32).toString('base64url')}`
  await withAccess(db, access, tx =>
    tx.insert(agentAccess).values({ userId: access.userId, label, keyHash: hashKey(key), keyHint: key.slice(-4), expiresAt: sql`now() + make_interval(days => ${days})` }))
  return key
}

/** Gilt sofort: Die Datenbank prüft den Zugang bei jeder einzelnen Abfrage eines Agenten. */
export const revokeAgentKey = async (access: Access, id: number): Promise<boolean> =>
  (await withAccess(db, access, tx => tx.update(agentAccess).set({ revokedAt: sql`now()` }).where(and(eq(agentAccess.id, id), isNull(agentAccess.revokedAt))).returning({ id: agentAccess.id }))).length === 1

export const loadAgents = (access: Access) =>
  withAccess(db, access, async tx => ({
    keys: await tx
      .select({
        id: agentAccess.id,
        label: agentAccess.label,
        keyHint: agentAccess.keyHint,
        createdAt: agentAccess.createdAt,
        expiresAt: agentAccess.expiresAt,
        revokedAt: agentAccess.revokedAt,
        isActive: sql<boolean>`${agentAccess.revokedAt} is null and ${agentAccess.expiresAt} > now()`,
        userId: agentAccess.userId,
        // Die Namen anderer Mitglieder sieht nur ein Admin, und nur er sieht auch deren Zugänge.
        userName: member.name,
      })
      .from(agentAccess)
      .innerJoin(member, eq(member.userId, agentAccess.userId))
      .orderBy(desc(agentAccess.id)),
    log: await tx.select().from(agentLog).orderBy(desc(agentLog.id)).limit(LOG_SHOWN),
  }))

/**
 * Wem gehört dieser Schlüssel? Die Antwort gibt die Datenbank (app.agent_person), über die Verbindung der Agenten.
 * Nichts davon gilt länger als diese eine Anfrage: Jede weitere Abfrage ermittelt Person und Rolle erneut.
 */
export async function findAgent(key: string): Promise<{ access: Access; expiresAt: number } | null> {
  if (!KEY_PATTERN.test(key)) return null
  const keyHash = hashKey(key)
  const { rows } = await withAccess(agentDb, { ...GUEST, agent: { id: 0, label: '', keyHash } }, tx =>
    tx.execute<{ id: number; label: string; user_id: string; name: string; role: Role; workgroup_id: number | null; workgroup: string | null; expires: number }>(
      sql`select access_id as id, label, user_id, person.name, role, workgroup_id, workgroup.name as workgroup, extract(epoch from expires_at)::int as expires
        from app.agent_person() as person left join katalog.workgroup on workgroup.id = person.workgroup_id`,
    ))
  const [row] = rows
  if (!row) return null
  const { role, name, user_id: userId, workgroup_id: workgroupId, workgroup } = row
  const agent = { id: row.id, label: row.label, keyHash }
  const expiresAt = row.expires
  if (role === 'admin') return { expiresAt, access: { role, userId, name, workgroupId: null, workgroup: null, agent } }
  if (role === 'bearbeiter' && workgroupId && workgroup) return { expiresAt, access: { role, userId, name, workgroupId, workgroup, agent } }
  return { expiresAt, access: { role: 'gast', userId, name, workgroupId: null, workgroup: null, agent } }
}
