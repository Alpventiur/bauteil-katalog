import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PartForm } from '@/components/part-form.tsx'
import { toFormValues } from '@/lib/part-input.ts'
import { requireRole } from '@/server/access.ts'
import { loadFormOptions, loadPart } from '@/server/parts.ts'

export const metadata: Metadata = { title: 'Bauteil bearbeiten' }

export default async function EditPartPage({ params }: PageProps<'/bauteil/[id]/bearbeiten'>) {
  const { id } = await params
  if (!/^\d{1,9}$/.test(id)) notFound()
  const access = await requireRole(`/bauteil/${id}/bearbeiten`, 'bearbeiter', 'admin')
  const found = await loadPart(access, Number(id))
  // Freigegebenes anderer Gruppen ist lesbar, aber nicht änderbar.
  if (!found || (access.role === 'bearbeiter' && access.workgroupId !== found.part.workgroupId)) notFound()
  const { part } = found
  const { manufacturers } = await loadFormOptions(access)
  const initial = { id: String(part.id), version: String(part.version), ...toFormValues({ ...part, price: part.priceCents / 100 }) }
  return (
    <>
      <h1 className="text-3xl">{part.name} bearbeiten</h1>
      <p className="mt-2 text-lg text-ink-soft">Nach dem Speichern ist das Bauteil wieder ein Entwurf und braucht eine neue Freigabe.</p>
      <PartForm initial={initial} manufacturers={manufacturers} workgroups={null} cancelHref={`/bauteil/${part.id}`} />
    </>
  )
}
