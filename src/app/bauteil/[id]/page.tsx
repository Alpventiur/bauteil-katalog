import { ArrowRight, PencilLine, Plus } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { ActionForm } from '@/components/action-form.tsx'
import { AxisTicks, BandTrack } from '@/components/spectrum.tsx'
import { Button } from '@/components/ui/button.tsx'
import { ConfirmDialog } from '@/components/ui/dialog.tsx'
import { Field, Textarea } from '@/components/ui/field.tsx'
import { StatusBadge } from '@/components/ui/status-badge.tsx'
import { CATEGORIES } from '@/lib/categories.ts'
import { parseFilter } from '@/lib/filter.ts'
import { formatAttribute, formatDate, formatPrice, formatRange, formatWavelength } from '@/lib/format.ts'
import { MAX_COMPARE, toggleCompare, withSelection } from '@/lib/selection.ts'
import { getAccess } from '@/server/access.ts'
import { deleteDraft, releasePart, returnPart, submitPart } from '@/server/actions.ts'
import { loadPart } from '@/server/parts.ts'

/** Titel und Seite brauchen dasselbe Bauteil. „cache“ sorgt dafür, dass es nur einmal geladen wird. */
const load = cache(async (id: string) => (/^\d{1,9}$/.test(id) ? loadPart(await getAccess(), Number(id)) : null))

export async function generateMetadata({ params }: PageProps<'/bauteil/[id]'>): Promise<Metadata> {
  return { title: (await load((await params).id))?.part.name ?? 'Nicht gefunden' }
}

const EVENTS = { angelegt: 'Angelegt', geaendert: 'Geändert', eingereicht: 'Eingereicht', freigegeben: 'Freigegeben', zurueckgegeben: 'Zurückgegeben' }

export default async function PartPage({ params, searchParams }: PageProps<'/bauteil/[id]'>) {
  const access = await getAccess()
  // Fremde Entwürfe liefert die Datenbank gar nicht erst. Für den Aufrufer sieht es aus, als gäbe es sie nicht.
  const found = await load((await params).id)
  if (!found) notFound()
  const { part, events } = found
  const { singular, attributes } = CATEGORIES[part.category]
  const canEdit = access.role === 'admin' || (access.role === 'bearbeiter' && access.workgroupId === part.workgroupId)
  const reference = { id: part.id, version: part.version }
  const selection = parseFilter(await searchParams).auswahl
  const canSelect = !selection.includes(part.id) && selection.length < MAX_COMPARE

  const facts: [string, string][] = [
    ['Kategorie', singular],
    ['Hersteller', part.manufacturer],
    ['Nummer', part.articleNumber],
    ...attributes.map((attribute): [string, string] => [attribute.label, formatAttribute(attribute, part.specs[attribute.key])]),
    ['Wellenlänge', formatWavelength(part.wavelengthMin, part.wavelengthMax)],
    ['Temperatur im Betrieb', formatRange(part.temperatureMin, part.temperatureMax, '°C')],
    ['Gepflegt von', `Arbeitsgruppe ${part.workgroup}`],
  ]

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <div>
          <h1 className="text-3xl">{part.name}</h1>
          <p className="mt-2 max-w-[65ch] text-lg text-ink-soft">{part.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-xl font-semibold">{formatPrice(part.priceCents)}</p>
          <Button asChild variant="outline">
            {canSelect ? (
              <Link href={withSelection('/', toggleCompare(selection, part.id))}>
                <Plus aria-hidden />
                Zum Vergleich
              </Link>
            ) : (
              <Link href={withSelection('/vergleich', selection)}>
                Vergleich ansehen
                <ArrowRight aria-hidden />
              </Link>
            )}
          </Button>
        </div>
      </div>

      {part.wavelengthMin !== null && part.wavelengthMax !== null && (
        <div className="stage mt-7 rounded-2xl bg-surface px-4 pt-6 pb-4 text-ink sm:px-6">
          <BandTrack min={part.wavelengthMin} max={part.wavelengthMax} className="h-9 rounded-md bg-raised" />
          <AxisTicks className="mt-2" />
        </div>
      )}

      <div className="mt-9 grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="daten">
          <h2 id="daten" className="text-xl">
            Daten
          </h2>
          <dl className="mt-3 border-b border-line">
            {facts.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)] gap-x-6 border-t border-line py-2.5">
                <dt className="text-ink-soft">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {canEdit && (
          <aside aria-label="Bearbeitung" className="grid gap-8">
            <section aria-labelledby="stand" className="grid gap-4 rounded-2xl bg-surface p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 id="stand" className="text-lg">
                  Stand
                </h2>
                <StatusBadge status={part.status} />
              </div>
              {part.status === 'entwurf' && <ActionForm key={part.version} action={submitPart} hidden={reference} label="Zur Freigabe einreichen" />}
              {part.status === 'eingereicht' &&
                (access.role === 'admin' ? (
                  <>
                    <ActionForm action={releasePart} hidden={reference} label="Freigeben" />
                    <ActionForm action={returnPart} hidden={reference} label="Zurückgeben" variant="outline" className="border-t border-line pt-4">
                      <Field id="comment" label="Hinweis für die Arbeitsgruppe">
                        {attributes => <Textarea {...attributes} name="comment" maxLength={300} required className="min-h-20" />}
                      </Field>
                    </ActionForm>
                  </>
                ) : (
                  <p className="text-sm text-ink-soft">Wartet auf die Freigabe durch einen Admin.</p>
                ))}
              {part.status !== 'entwurf' && <p className="text-sm text-ink-soft">Eine Änderung setzt den Stand zurück auf Entwurf{part.status === 'freigegeben' ? '. Bis zur nächsten Freigabe ist das Bauteil dann nicht im Katalog.' : '.'}</p>}
              <Button asChild variant="outline">
                <Link href={`/bauteil/${part.id}/bearbeiten`}>
                  <PencilLine aria-hidden />
                  Bearbeiten
                </Link>
              </Button>
              {part.status === 'entwurf' && (
                <ConfirmDialog trigger={<Button variant="danger">Entwurf löschen</Button>} title="Entwurf löschen?" description={`„${part.name}“ und sein Verlauf werden endgültig entfernt.`}>
                  <ActionForm action={deleteDraft} hidden={reference} label="Endgültig löschen" variant="danger" />
                </ConfirmDialog>
              )}
            </section>

            <section aria-labelledby="verlauf">
              <h2 id="verlauf" className="text-lg">
                Verlauf
              </h2>
              <p className="text-sm text-ink-soft">Nur für die Arbeitsgruppe {part.workgroup} und Admins sichtbar.</p>
              <ol className="mt-3 border-b border-line">
                {events.map(event => (
                  <li key={event.id} className="border-t border-line py-2.5 text-sm">
                    <p className="flex justify-between gap-4">
                      <span className="font-medium">{EVENTS[event.kind]}</span>
                      <time dateTime={event.createdAt.toISOString()} className="text-ink-soft">
                        {formatDate(event.createdAt)}
                      </time>
                    </p>
                    <p className="text-ink-soft">{event.actorName}</p>
                    {event.comment && <p className="mt-1">„{event.comment}“</p>}
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        )}
      </div>
    </>
  )
}
