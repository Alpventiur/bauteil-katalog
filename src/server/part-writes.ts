import 'server-only'
import { and, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Transaction } from '@/db/access.ts'
import { part, partEvent } from '@/db/schema.ts'
import type { PartInput } from '@/lib/part-input.ts'
import type { Access } from '@/lib/roles.ts'

/**
 * Die zwei Wege, auf denen sich ein Bauteil ändert: neuer Inhalt und nächster Schritt im Ablauf.
 * Formulare und übernommene Vorschläge von Agenten gehen beide hier durch. Einen dritten Weg gibt es nicht.
 */
export type Editor = Exclude<Access, { role: 'gast' }>
export const canEdit = (access: Access): access is Editor => access.role !== 'gast'

export const idSchema = z.coerce.number().int().positive().max(2 ** 31 - 1)
export const reference = z.object({ id: idSchema, version: idSchema })
export type Reference = z.infer<typeof reference>
type Written = { id: number; workgroupId: number } | undefined

/** Drizzle verpackt Fehler der Datenbank. Der Code verrät, was los war: 23505 doppelter Wert, 23503 Verweis ins Leere, 42501 von einer Zugriffsregel abgelehnt, KA001 veralteter Vorschlag. */
export const databaseCode = (error: unknown): string | undefined => {
  const cause = error instanceof Error && error.cause ? error.cause : error
  return typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : undefined
}

const log = (tx: Transaction, access: Editor, target: { id: number; workgroupId: number }, kind: (typeof partEvent.$inferInsert)['kind'], comment?: string) =>
  tx.insert(partEvent).values({ partId: target.id, workgroupId: target.workgroupId, kind, comment: comment || null, actorId: access.userId, actorName: access.name })

/** Legt an oder ändert. Beim Ändern trifft es nur, wenn die Version noch stimmt, sonst kommt nichts zurück. */
export async function writePart(tx: Transaction, access: Editor, data: PartInput, target: Reference | { workgroupId: number }, comment?: string): Promise<Written> {
  const { price, ...fields } = data
  // Jede Änderung geht zurück auf „Entwurf“: Was Gäste sehen, hat immer ein Admin so freigegeben.
  const row = { ...fields, priceCents: Math.round(price * 100), status: 'entwurf' as const, releasedAt: null }
  const [written] =
    'id' in target
      ? await tx
          .update(part)
          .set({ ...row, version: target.version + 1, updatedAt: new Date() })
          .where(and(eq(part.id, target.id), eq(part.version, target.version)))
          .returning({ id: part.id, workgroupId: part.workgroupId })
      : await tx.insert(part).values({ ...row, workgroupId: target.workgroupId, createdBy: access.userId }).returning({ id: part.id, workgroupId: part.workgroupId })
  if (written) await log(tx, access, written, 'id' in target ? 'geaendert' : 'angelegt', comment)
  return written
}

export interface Step {
  from: 'entwurf' | 'eingereicht'
  to: 'entwurf' | 'eingereicht' | 'freigegeben'
  event: 'eingereicht' | 'freigegeben' | 'zurueckgegeben'
}
export const SUBMIT: Step = { from: 'entwurf', to: 'eingereicht', event: 'eingereicht' }
export const RELEASE: Step = { from: 'eingereicht', to: 'freigegeben', event: 'freigegeben' }
export const RETURN: Step = { from: 'eingereicht', to: 'entwurf', event: 'zurueckgegeben' }

/** Ein Schritt im Ablauf Entwurf, Eingereicht, Freigegeben. Trifft nur, wenn Stand und Version noch stimmen. */
export async function movePart(tx: Transaction, access: Editor, { id, version }: Reference, step: Step, comment?: string): Promise<Written> {
  const [moved] = await tx
    .update(part)
    .set({ status: step.to, version: sql`${part.version} + 1`, updatedAt: new Date(), releasedAt: step.to === 'freigegeben' ? new Date() : null })
    .where(and(eq(part.id, id), eq(part.version, version), eq(part.status, step.from)))
    .returning({ id: part.id, workgroupId: part.workgroupId })
  if (moved) await log(tx, access, moved, step.event, comment)
  return moved
}
