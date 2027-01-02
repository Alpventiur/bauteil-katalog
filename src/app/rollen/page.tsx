import { asc } from 'drizzle-orm'
import type { Metadata } from 'next'
import { MemberForm } from '@/components/member-form.tsx'
import { withAccess } from '@/db/access.ts'
import { db } from '@/db/client.ts'
import { member } from '@/db/schema.ts'
import { requireRole } from '@/server/access.ts'
import { loadFormOptions } from '@/server/parts.ts'

export const metadata: Metadata = { title: 'Rollen' }

export default async function RolesPage() {
  const access = await requireRole('/rollen', 'admin')
  const members = await withAccess(db, access, tx => tx.select().from(member).orderBy(asc(member.name)))
  const { workgroups } = await loadFormOptions(access)
  return (
    <>
      <h1 className="text-3xl">Rollen</h1>
      <p className="mt-2 max-w-[65ch] text-lg text-ink-soft">Eine Änderung gilt sofort, auch für jemanden, der gerade angemeldet ist.</p>
      <ul className="mt-8 border-b border-line">
        {members.map(({ userId, name, email, role, workgroupId }) => (
          <li key={userId} className="grid items-center gap-x-8 gap-y-3 border-t border-line py-4 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
            <div>
              <h2 className="text-base">{name}</h2>
              <p className="text-sm break-words text-ink-soft">{email}</p>
            </div>
            {userId === access.userId ? (
              <p className="text-ink-soft">Admin. Die eigene Rolle lässt sich nicht ändern, so bleibt immer ein Admin übrig.</p>
            ) : (
              <MemberForm userId={userId} name={name} role={role} workgroupId={workgroupId} workgroups={workgroups} />
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
