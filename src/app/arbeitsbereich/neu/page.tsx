import type { Metadata } from 'next'
import { PartForm } from '@/components/part-form.tsx'
import { requireRole } from '@/server/access.ts'
import { loadFormOptions } from '@/server/parts.ts'

export const metadata: Metadata = { title: 'Bauteil anlegen' }

export default async function NewPartPage() {
  const access = await requireRole('/arbeitsbereich/neu', 'bearbeiter', 'admin')
  const { manufacturers, workgroups } = await loadFormOptions(access)
  return (
    <>
      <h1 className="text-3xl">Bauteil anlegen</h1>
      <p className="mt-2 text-lg text-ink-soft">{access.role === 'bearbeiter' ? `Gehört zur Arbeitsgruppe ${access.workgroup} und ist bis zur Freigabe nur dort zu sehen.` : 'Bis zur Freigabe nur in der gewählten Arbeitsgruppe zu sehen.'}</p>
      <PartForm initial={{}} manufacturers={manufacturers} workgroups={access.role === 'admin' ? workgroups : null} cancelHref="/arbeitsbereich" />
    </>
  )
}
