import 'server-only'
import { eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { withAccess } from '@/db/access.ts'
import { db } from '@/db/client.ts'
import { member, workgroup } from '@/db/schema.ts'
import { GUEST, type Access, type Role } from '@/lib/roles.ts'
import { auth } from './auth.ts'

/**
 * Wer ruft gerade auf? Erst die Sitzung (Cookie), dann Name, Rolle und Arbeitsgruppe frisch aus der Datenbank.
 * Nichts davon kommt aus dem Browser. Entzieht ein Admin die Rolle, gilt das deshalb schon beim nächsten Klick.
 * Auch der Name stammt aus der Mitgliederliste des Katalogs und nicht aus dem Konto der Anmeldung: Er steht später im Verlauf.
 * „cache“ merkt sich das Ergebnis nur für diesen einen Seitenaufruf.
 */
export const getAccess = cache(async (): Promise<Access> => {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return GUEST
  const userId = session.user.id
  const known: Access = { ...GUEST, userId, name: session.user.name }
  const [row] = await withAccess(db, known, tx =>
    tx
      .select({ name: member.name, role: member.role, workgroupId: member.workgroupId, workgroup: workgroup.name })
      .from(member)
      .leftJoin(workgroup, eq(workgroup.id, member.workgroupId))
      .where(eq(member.userId, userId)),
  )
  if (!row) return known
  const { name, role } = row
  if (role === 'admin') return { role, userId, name, workgroupId: null, workgroup: null }
  if (role === 'bearbeiter' && row.workgroupId && row.workgroup) return { role, userId, name, workgroupId: row.workgroupId, workgroup: row.workgroup }
  return { ...known, name }
})

type AccessOf<R extends Role> = Extract<Access, { role: R }>

/** Für Seiten, die nicht jeder sehen soll. Schickt zur Anmeldung, statt einen Fehler zu zeigen. */
export async function requireRole<R extends Role>(path: string, ...roles: R[]): Promise<AccessOf<R>> {
  const access = await getAccess()
  if (!(roles as Role[]).includes(access.role)) redirect(`/anmelden?weiter=${encodeURIComponent(path)}`)
  return access as AccessOf<R>
}
