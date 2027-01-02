import 'server-only'
import { and, count, desc, eq, ne, sql } from 'drizzle-orm'
import { withAccess, type Transaction } from '@/db/access.ts'
import { proposal } from '@/db/agent-schema.ts'
import { db } from '@/db/client.ts'
import { part, workgroup } from '@/db/schema.ts'
import { fieldRows, type FieldRow } from '@/lib/field-rows.ts'
import { parsePartInput } from '@/lib/part-input.ts'
import { STATUS_LABELS, type Access } from '@/lib/roles.ts'
import { listManufacturers } from './parts.ts'
import { movePart, SUBMIT, writePart, type Editor } from './part-writes.ts'
import { Refusal } from './refusal.ts'

/**
 * Die Seite der Menschen: Vorschläge ansehen und entscheiden. Angelegt werden sie nur vom MCP-Anschluss (src/server/mcp).
 * Auch hier steht kein Filter nach Arbeitsgruppe, darum kümmern sich die Zugriffsregeln.
 */
const DECIDED_SHOWN = 20

const selectProposals = (tx: Transaction) =>
  tx
    .select({ proposal, workgroup: workgroup.name, partName: part.name, partStatus: part.status, partVersion: part.version })
    .from(proposal)
    .innerJoin(workgroup, eq(workgroup.id, proposal.workgroupId))
    .leftJoin(part, eq(part.id, proposal.partId))

type Row = Awaited<ReturnType<typeof selectProposals>>[number]

/** Was sich durch den Vorschlag ändert. Der Stand gehört dazu: Wer Freigegebenes ändert, nimmt es aus dem Katalog. */
function rowsOf({ proposal: { kind, before, after, status }, partStatus }: Row, manufacturers: ReadonlyMap<string, string>): FieldRow[] {
  const step = (from: string | null, to: string): FieldRow => ({ label: 'Stand', before: from, after: to, isChanged: true })
  if (!after) return [step(STATUS_LABELS.entwurf, STATUS_LABELS.eingereicht)]
  const rows = fieldRows(before, after, manufacturers)
  if (kind === 'anlegen') return [...rows, step(null, STATUS_LABELS.entwurf)]
  return status === 'offen' && partStatus && partStatus !== 'entwurf' ? [...rows, step(STATUS_LABELS[partStatus], STATUS_LABELS.entwurf)] : rows
}

export type ProposalView = Omit<Row, 'partVersion'> & { rows: FieldRow[]; isStale: boolean }

export const loadProposals = (access: Access): Promise<{ open: ProposalView[]; decided: ProposalView[] }> =>
  withAccess(db, access, async tx => {
    const manufacturers = new Map((await listManufacturers(tx)).map(({ id, name }) => [String(id), name]))
    const view = (row: Row): ProposalView => ({ ...row, rows: rowsOf(row, manufacturers), isStale: row.proposal.kind !== 'anlegen' && row.partVersion !== row.proposal.partVersion })
    const open = await selectProposals(tx).where(eq(proposal.status, 'offen')).orderBy(desc(proposal.id))
    const decided = await selectProposals(tx).where(ne(proposal.status, 'offen')).orderBy(desc(proposal.decidedAt), desc(proposal.id)).limit(DECIDED_SHOWN)
    return { open: open.map(view), decided: decided.map(view) }
  })

export const countOpenProposals = (access: Access): Promise<number> =>
  withAccess(db, access, async tx => (await tx.select({ value: count() }).from(proposal).where(eq(proposal.status, 'offen')))[0]?.value ?? 0)

/** Trifft nur, solange der Vorschlag offen ist. Entscheiden zwei gleichzeitig, wartet der Zweite und geht dann leer aus. */
async function decide(tx: Transaction, access: Editor, id: number, decision: { status: 'uebernommen'; partId?: number } | { status: 'abgelehnt'; decisionComment: string | null }): Promise<boolean> {
  const decided = await tx
    .update(proposal)
    .set({ ...decision, decidedAt: sql`now()`, decidedBy: access.userId, decidedName: access.name })
    .where(and(eq(proposal.id, id), eq(proposal.status, 'offen')))
    .returning({ id: proposal.id })
  return decided.length === 1
}

export const declineProposal = (access: Editor, id: number, comment: string): Promise<boolean> =>
  withAccess(db, access, tx => decide(tx, access, id, { status: 'abgelehnt', decisionComment: comment || null }))

/**
 * Führt einen Vorschlag aus, und zwar mit den Rechten des Menschen, der ihn übernimmt, nicht mit denen des Agenten.
 * Alles geschieht in einer Transaktion: Entweder ist das Bauteil geändert und der Vorschlag erledigt, oder keines von beiden.
 * Der Inhalt geht noch einmal durch dieselbe Prüfung wie ein Formular. Liefert null, wenn schon jemand entschieden hat.
 */
export const executeProposal = (access: Editor, id: number): Promise<{ partId: number } | null> =>
  withAccess(db, access, async tx => {
    const [open] = await tx.select().from(proposal).where(and(eq(proposal.id, id), eq(proposal.status, 'offen'))).for('update')
    if (!open) return null
    const comment = `Vorschlag ${open.id} des Agenten ${open.agentLabel}, Zugang von ${open.userName}`
    const input = () => {
      const { data } = parsePartInput(open.after ?? {})
      if (!data) throw new Refusal('Der Vorschlag passt nicht mehr zu den heutigen Regeln für Eingaben. Bitte ablehnen.')
      return data
    }

    if (open.kind === 'anlegen') {
      const created = await writePart(tx, access, input(), { workgroupId: open.workgroupId }, comment)
      if (!created || !(await decide(tx, access, id, { status: 'uebernommen', partId: created.id }))) throw new Refusal('Das hat nicht geklappt. Bitte die Seite neu laden.')
      return { partId: created.id }
    }

    // Erst entscheiden, dann ändern: Beim Entscheiden prüft ein Auslöser in der Datenbank, ob das Bauteil noch die Version des Vorschlags hat,
    // und sperrt es bis zum Ende der Transaktion (drizzle/0010_agent_rechte.sql).
    await decide(tx, access, id, { status: 'uebernommen' })
    const target = { id: open.partId ?? 0, version: open.partVersion ?? 0 }
    const written = open.kind === 'aendern' ? await writePart(tx, access, input(), target, comment) : await movePart(tx, access, target, SUBMIT, comment)
    if (!written) throw new Refusal('Das Bauteil passt nicht mehr zu diesem Vorschlag. Bitte ablehnen.')
    return { partId: written.id }
  })
