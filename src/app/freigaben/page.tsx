import type { Metadata } from 'next'
import Link from 'next/link'
import { ActionForm } from '@/components/action-form.tsx'
import { BandTrack } from '@/components/spectrum.tsx'
import { CATEGORIES } from '@/lib/categories.ts'
import { formatAttribute, formatPrice, formatWavelength } from '@/lib/format.ts'
import { requireRole } from '@/server/access.ts'
import { releasePart } from '@/server/actions.ts'
import { loadByStatus } from '@/server/parts.ts'

export const metadata: Metadata = { title: 'Freigaben' }

export default async function ReleasesPage() {
  const access = await requireRole('/freigaben', 'admin')
  const parts = await loadByStatus(access, 'eingereicht')
  return (
    <>
      <h1 className="text-3xl">Freigaben</h1>
      <p className="mt-2 max-w-[65ch] text-lg text-ink-soft">Eingereichte Bauteile aus allen Arbeitsgruppen. Erst nach der Freigabe sind sie für alle im Katalog zu sehen.</p>
      {parts.length === 0 && <p className="mt-8 rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center text-lg">Gerade wartet nichts auf eine Freigabe.</p>}
      <ul className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {parts.map(part => (
          <li key={part.id} className="grid grid-cols-1 content-start gap-4 rounded-2xl bg-surface p-5">
            <div className="flex items-start justify-between gap-6">
              <div className="min-w-0">
                <h2 className="text-lg break-words hyphens-auto">
                  <Link href={`/bauteil/${part.id}`} className="underline decoration-line-strong decoration-1 underline-offset-4 hover:decoration-2">
                    {part.name}
                  </Link>
                </h2>
                <p className="condensed text-sm text-ink-soft">
                  {part.manufacturer}, {part.articleNumber}
                </p>
              </div>
              <p className="text-right text-sm">
                <span className="block text-ink-soft">Arbeitsgruppe</span>
                {part.workgroup}
              </p>
            </div>
            <p>{part.description}</p>
            <div>
              {part.wavelengthMin !== null && part.wavelengthMax !== null && <BandTrack min={part.wavelengthMin} max={part.wavelengthMax} />}
              <p className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-sm text-ink-soft">
                <span>{formatWavelength(part.wavelengthMin, part.wavelengthMax)}</span>
                <span>{CATEGORIES[part.category].attributes.map(attribute => formatAttribute(attribute, part.specs[attribute.key])).join(', ')}</span>
                <span>{formatPrice(part.priceCents)}</span>
              </p>
            </div>
            <ActionForm
              action={releasePart}
              hidden={{ id: part.id, version: part.version }}
              className="justify-items-start"
              label={
                <>
                  Freigeben<span className="sr-only">: {part.name}</span>
                </>
              }
            />
          </li>
        ))}
      </ul>
    </>
  )
}
