import { Plus } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { Button } from '@/components/ui/button.tsx'
import { StatusBadge } from '@/components/ui/status-badge.tsx'
import { CATEGORIES } from '@/lib/categories.ts'
import { formatDate } from '@/lib/format.ts'
import { STATUSES } from '@/lib/roles.ts'
import { requireRole } from '@/server/access.ts'
import { loadFormOptions, loadWorkspace } from '@/server/parts.ts'

export const metadata: Metadata = { title: 'Arbeitsbereich' }

export default async function WorkspacePage() {
  const access = await requireRole('/arbeitsbereich', 'bearbeiter', 'admin')
  const groups = access.role === 'bearbeiter' ? [{ id: access.workgroupId, name: access.workgroup }] : (await loadFormOptions(access)).workgroups
  const lists = await Promise.all(groups.map(async group => ({ ...group, parts: await loadWorkspace(access, group.id) })))
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">Arbeitsbereich</h1>
          <p className="mt-2 text-lg text-ink-soft">{access.role === 'bearbeiter' ? `Alles, was die Arbeitsgruppe ${access.workgroup} pflegt.` : 'Als Admin mit Blick auf alle Arbeitsgruppen.'}</p>
        </div>
        <Button asChild>
          <Link href="/arbeitsbereich/neu">
            <Plus aria-hidden />
            Bauteil anlegen
          </Link>
        </Button>
      </div>

      {lists.map(({ id, name, parts }) => {
        // Zuerst, was noch Arbeit macht
        const sorted = parts.toSorted((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status))
        return (
          <section key={id} aria-labelledby={`gruppe-${id}`} className="mt-10">
            <h2 id={`gruppe-${id}`} className="text-xl">
              Arbeitsgruppe {name}
            </h2>
            <ul className="mt-3 border-b border-line">
              {sorted.map(part => (
                <li key={part.id} className="grid items-center gap-x-6 gap-y-1.5 border-t border-line py-3 sm:grid-cols-[9rem_minmax(0,1fr)_8rem_11rem]">
                  <StatusBadge status={part.status} />
                  <div>
                    <Link href={`/bauteil/${part.id}`} className="font-medium underline decoration-line-strong decoration-1 underline-offset-4 hover:decoration-2">
                      {part.name}
                    </Link>
                    <p className="condensed text-sm text-ink-soft">
                      {part.manufacturer}, {part.articleNumber}
                    </p>
                  </div>
                  <p className="hidden text-sm text-ink-soft sm:block">{CATEGORIES[part.category].singular}</p>
                  <p className="text-sm text-ink-soft sm:text-right">{formatDate(part.updatedAt)}</p>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}
