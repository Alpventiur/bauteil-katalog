'use server'

import { and, eq } from 'drizzle-orm'
import { refresh } from 'next/cache'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { withAccess } from '@/db/access.ts'
import { db } from '@/db/client.ts'
import { member, part } from '@/db/schema.ts'
import { parsePartInput, type FormErrors, type FormValues } from '@/lib/part-input.ts'
import { ROLES } from '@/lib/roles.ts'
import { visibleText } from '@/lib/visible-text.ts'
import { getAccess } from './access.ts'
import { createAgentKey, LIFETIMES, revokeAgentKey } from './agent-access.ts'
import { auth } from './auth.ts'
import { canEdit, databaseCode, idSchema, movePart, reference, RELEASE, RETURN, SUBMIT, writePart, type Step } from './part-writes.ts'
import { declineProposal, executeProposal } from './proposals.ts'
import { Refusal } from './refusal.ts'

/**
 * Alle schreibenden Vorgänge. Jede Funktion ist von außen als Web-Adresse erreichbar, auch ohne die Knöpfe der Oberfläche.
 * Darum prüft jede selbst: Wer ist das (getAccess)? Sind die Eingaben gültig (Zod)? Die Datenbank prüft danach noch einmal.
 */
export interface FormState {
  errors: FormErrors
  message: string
}

export interface ActionState {
  ok: boolean
  message: string
}

const NOT_ALLOWED = 'Für diesen Schritt fehlt die Berechtigung.'
const INVALID = 'Einige Angaben fehlen oder passen nicht.'
const CHANGED = 'Jemand anders hat das Bauteil inzwischen geändert. Bitte die Seite neu laden und den Stand prüfen.'
const DECIDED = 'Über diesen Vorschlag hat schon jemand entschieden. Bitte die Seite neu laden.'
const failed = (message: string): ActionState => ({ ok: false, message })

export async function savePart(_previous: FormState, formData: FormData): Promise<FormState> {
  const values: FormValues = Object.fromEntries([...formData].flatMap(([key, value]) => (typeof value === 'string' && !key.startsWith('$') ? [[key, value]] : [])))
  const reject = (message: string, errors: FormErrors = {}): FormState => ({ message, errors })

  const access = await getAccess()
  if (!canEdit(access)) return reject(NOT_ALLOWED)
  const { data, errors } = parsePartInput(values)
  if (errors) return reject(INVALID, errors)

  const existing = 'id' in values ? reference.safeParse(values) : null
  if (existing && !existing.success) return reject(CHANGED)
  const chosenGroup = access.role === 'admin' ? idSchema.safeParse(values.workgroupId).data : access.workgroupId
  let saved: { id: number; workgroupId: number } | undefined
  try {
    const target = existing ? existing.data : chosenGroup ? { workgroupId: chosenGroup } : null
    if (target) saved = await withAccess(db, access, tx => writePart(tx, access, data, target))
  } catch (error) {
    const code = databaseCode(error)
    if (code === '23505') return reject(INVALID, { articleNumber: 'Diese Nummer gibt es in der Arbeitsgruppe schon' })
    // Über die Auswahlfelder kommt das nicht vor, über eine selbst gebaute Anfrage schon.
    if (code === '23503') return reject('Den gewählten Hersteller oder die Arbeitsgruppe gibt es nicht mehr. Bitte die Seite neu laden.')
    if (code === '42501') return reject(NOT_ALLOWED)
    throw error
  }
  if (!saved) return existing ? reject(CHANGED) : reject('Bitte eine Arbeitsgruppe wählen.')
  redirect(`/bauteil/${saved.id}`)
}

async function move(formData: FormData, step: Step, { adminOnly, done }: { adminOnly: boolean; done: string }): Promise<ActionState> {
  const access = await getAccess()
  if (!canEdit(access) || (adminOnly && access.role !== 'admin')) return failed(NOT_ALLOWED)
  const target = reference.safeParse(Object.fromEntries(formData))
  const comment = z.string().trim().max(300).safeParse(formData.get('comment') ?? '')
  if (!target.success || !comment.success) return failed('Die Angaben passen nicht. Ein Hinweis darf höchstens 300 Zeichen haben.')
  const moved = await withAccess(db, access, tx => movePart(tx, access, target.data, step, comment.data))
  refresh()
  return moved ? { ok: true, message: done } : failed(CHANGED)
}

export async function submitPart(_previous: ActionState, formData: FormData): Promise<ActionState> {
  return move(formData, SUBMIT, { adminOnly: false, done: 'Eingereicht. Ein Admin kann das Bauteil jetzt freigeben.' })
}

export async function releasePart(_previous: ActionState, formData: FormData): Promise<ActionState> {
  return move(formData, RELEASE, { adminOnly: true, done: 'Freigegeben. Das Bauteil steht jetzt für alle im Katalog.' })
}

export async function returnPart(_previous: ActionState, formData: FormData): Promise<ActionState> {
  return move(formData, RETURN, { adminOnly: true, done: 'Zurückgegeben. Die Arbeitsgruppe sieht den Hinweis im Verlauf.' })
}

export async function deleteDraft(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const access = await getAccess()
  if (!canEdit(access)) return failed(NOT_ALLOWED)
  const target = reference.safeParse(Object.fromEntries(formData))
  if (!target.success) return failed('Die Angaben passen nicht.')
  const { id, version } = target.data
  const deleted = await withAccess(db, access, tx => tx.delete(part).where(and(eq(part.id, id), eq(part.version, version), eq(part.status, 'entwurf'))).returning({ id: part.id }))
  if (deleted.length === 0) return failed(CHANGED)
  redirect('/arbeitsbereich')
}

const memberInput = z
  .object({ userId: z.string().min(1).max(100), role: z.enum(ROLES), workgroupId: z.union([z.literal('').transform(() => null), idSchema]) })
  .refine(({ role, workgroupId }) => role !== 'bearbeiter' || workgroupId !== null, { error: 'Bearbeiter brauchen eine Arbeitsgruppe.' })

export async function setMember(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const access = await getAccess()
  if (access.role !== 'admin') return failed(NOT_ALLOWED)
  const input = memberInput.safeParse({ workgroupId: '', ...Object.fromEntries(formData) })
  if (!input.success) return failed(input.error.issues[0]?.message ?? 'Die Angaben passen nicht.')
  const { userId, role, workgroupId } = input.data
  if (userId === access.userId) return failed('Die eigene Rolle lässt sich nicht ändern. So bleibt immer ein Admin übrig.')
  try {
    const [changed] = await withAccess(db, access, tx =>
      tx.update(member).set({ role, workgroupId: role === 'bearbeiter' ? workgroupId : null }).where(eq(member.userId, userId)).returning({ name: member.name }))
    refresh()
    return changed ? { ok: true, message: `Gespeichert für ${changed.name}.` } : failed('Dieses Konto gibt es nicht.')
  } catch (error) {
    const code = databaseCode(error)
    if (code === '23503') return failed('Diese Arbeitsgruppe gibt es nicht mehr. Bitte die Seite neu laden.')
    // Die Datenbank prüft beim Schreiben noch einmal, ob die eigene Rolle noch stimmt. Ein anderer Admin kann sie gerade entzogen haben.
    if (code === '42501') return failed(NOT_ALLOWED)
    throw error
  }
}

/** Übernimmt den Vorschlag eines Agenten. Ausgeführt wird er mit den Rechten dessen, der hier klickt. */
export async function acceptProposal(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const access = await getAccess()
  if (!canEdit(access)) return failed(NOT_ALLOWED)
  const id = idSchema.safeParse(formData.get('id'))
  if (!id.success) return failed('Die Angaben passen nicht.')
  try {
    const done = await executeProposal(access, id.data)
    refresh()
    return done ? { ok: true, message: 'Übernommen. Die Änderung steht mit Ihrem Namen im Verlauf des Bauteils.' } : failed(DECIDED)
  } catch (error) {
    const code = databaseCode(error)
    if (code === 'KA001') {
      refresh()
      return failed('Das Bauteil hat sich seit dem Vorschlag geändert. Er lässt sich nicht mehr übernehmen, nur noch ablehnen.')
    }
    if (code === '23505') return failed('Diese Nummer gibt es in der Arbeitsgruppe inzwischen schon. Der Vorschlag lässt sich nur noch ablehnen.')
    if (code === '42501') return failed(NOT_ALLOWED)
    if (error instanceof Refusal) return failed(error.message)
    throw error
  }
}

export async function rejectProposal(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const access = await getAccess()
  if (!canEdit(access)) return failed(NOT_ALLOWED)
  const input = z.object({ id: idSchema, comment: z.string().trim().max(300).default('') }).safeParse(Object.fromEntries(formData))
  if (!input.success) return failed('Die Angaben passen nicht. Ein Hinweis darf höchstens 300 Zeichen haben.')
  const done = await declineProposal(access, input.data.id, input.data.comment)
  refresh()
  return done ? { ok: true, message: 'Abgelehnt. Am Bauteil hat sich nichts geändert.' } : failed(DECIDED)
}

export interface KeyState extends ActionState {
  /** Nur in dieser einen Antwort. Gespeichert ist der Schlüssel nirgends, auch nicht auf dem Server. */
  key?: string
}

export async function createAgent(_previous: KeyState, formData: FormData): Promise<KeyState> {
  const access = await getAccess()
  if (!canEdit(access)) return failed(NOT_ALLOWED)
  const input = z
    .object({ label: z.string().transform(visibleText).pipe(z.string().min(1).max(40)), days: z.coerce.number().refine(days => LIFETIMES.some(allowed => allowed === days)) })
    .safeParse(Object.fromEntries(formData))
  if (!input.success) return failed('Bitte einen Namen mit höchstens 40 Zeichen eingeben.')
  const key = await createAgentKey(access, input.data.label, input.data.days)
  refresh()
  return { ok: true, message: `Zugang für ${input.data.label} angelegt.`, key }
}

export async function revokeAgent(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const access = await getAccess()
  if (!access.userId) return failed(NOT_ALLOWED)
  const id = idSchema.safeParse(formData.get('id'))
  if (!id.success) return failed('Die Angaben passen nicht.')
  const done = await revokeAgentKey(access, id.data)
  refresh()
  return done ? { ok: true, message: 'Widerrufen. Der Agent kommt ab sofort nicht mehr herein.' } : failed('Diesen Zugang gibt es nicht, oder er ist schon widerrufen.')
}

export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() })
  redirect('/')
}
