import { X } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { PartSearch } from '@/components/part-search.tsx'
import { SelectionLink, SelectionProvider } from '@/components/selection.tsx'
import { AxisTicks, BandTrack } from '@/components/spectrum.tsx'
import { Button } from '@/components/ui/button.tsx'
import { StatusBadge } from '@/components/ui/status-badge.tsx'
import { CATEGORIES, type Attribute } from '@/lib/categories.ts'
import { cn } from '@/lib/cn.ts'
import { parseFilter } from '@/lib/filter.ts'
import { formatAttribute, formatPrice, formatRange, formatWavelength } from '@/lib/format.ts'
import { MAX_COMPARE, toggleCompare, withSelection } from '@/lib/selection.ts'
import { bandStyle, commonRange } from '@/lib/spectrum.ts'
import { getAccess } from '@/server/access.ts'
import { loadExampleSelection, loadSelection } from '@/server/parts.ts'

export const metadata: Metadata = { title: 'Vergleich' }

const urlFor = (ids: readonly number[], onlyDifferences = false) => {
  const query = [ids.length ? `auswahl=${ids.join(',')}` : '', onlyDifferences ? 'nur=unterschiede' : ''].filter(Boolean).join('&')
  return query ? `/vergleich?${query}` : '/vergleich'
}

export default async function ComparePage({ searchParams }: PageProps<'/vergleich'>) {
  const params = await searchParams
  const access = await getAccess()
  const parts = await loadSelection(access, parseFilter(params).auswahl)
  const ids = parts.map(({ id }) => id)

  if (parts.length === 0) {
    const example = await loadExampleSelection(access)
    return (
      <>
        <h1 className="text-3xl">Vergleich</h1>
        <p className="mt-2 max-w-[62ch] text-lg text-ink-soft">Bis zu {MAX_COMPARE} Bauteile nebeneinander. Auswählen geht im Katalog oder gleich hier.</p>
        <div className="mt-7 max-w-md">
          <PartSearch selection={ids} />
        </div>
        {example.length > 0 && (
          <div className="mt-10 max-w-[62ch] rounded-2xl bg-surface p-6">
            <h2 className="text-lg">Ein Beispiel: Passt das zusammen?</h2>
            <p className="mt-1 mb-4 text-ink-soft">Eine Laserdiode, eine Linse, ein Filter und eine Fotodiode. Das Spektrum zeigt, ob das Licht der Diode bis zum Empfänger kommt.</p>
            <Button asChild variant="outline">
              <Link href={urlFor(example)}>Beispiel ansehen</Link>
            </Button>
          </div>
        )}
      </>
    )
  }

  const onlyDifferences = params.nur === 'unterschiede'
  const common = commonRange(parts)
  // Merkmale aller beteiligten Kategorien, jedes nur einmal
  const attributes = [...new Map(parts.flatMap(({ category }) => CATEGORIES[category].attributes.map((attribute): [string, Attribute] => [attribute.key, attribute]))).values()]
  const rows: [string, string[]][] = [
    ['Kategorie', parts.map(({ category }) => CATEGORIES[category].singular)],
    ['Hersteller', parts.map(({ manufacturer }) => manufacturer)],
    ['Preis', parts.map(({ priceCents }) => formatPrice(priceCents))],
    ['Wellenlänge', parts.map(({ wavelengthMin, wavelengthMax }) => formatWavelength(wavelengthMin, wavelengthMax))],
    ...attributes.map((attribute): [string, string[]] => [
      attribute.label,
      parts.map(({ category, specs }) => (CATEGORIES[category].attributes.includes(attribute) || attribute.key in specs ? formatAttribute(attribute, specs[attribute.key]) : '')),
    ]),
    ['Temperatur im Betrieb', parts.map(({ temperatureMin, temperatureMax }) => formatRange(temperatureMin, temperatureMax, '°C'))],
    ['Arbeitsgruppe', parts.map(({ workgroup }) => workgroup)],
  ]
  const visibleRows = onlyDifferences ? rows.filter(([, values]) => new Set(values).size > 1) : rows

  return (
    <SelectionProvider ids={ids}>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div>
          <h1 className="text-3xl">Vergleich</h1>
          <p className="mt-2 text-lg text-ink-soft">{commonText(common)}</p>
        </div>
        {parts.length < MAX_COMPARE && (
          <div className="w-full sm:w-80">
            <PartSearch selection={ids} />
          </div>
        )}
      </div>

      {common.count > 0 && (
        <div className="stage mt-7 rounded-2xl bg-surface px-4 pt-5 pb-4 text-ink sm:px-6">
          <div className="grid gap-x-6 sm:grid-cols-[13rem_minmax(0,1fr)]">
            <ul aria-hidden className="hidden content-start gap-3 text-sm sm:grid">
              {parts.map(({ id, name }) => (
                <li key={id} className="truncate leading-6">
                  {name}
                </li>
              ))}
            </ul>
            <div>
              <div className="relative grid gap-3">
                {/* Der Streifen quer über alle Balken ist der gemeinsame Bereich */}
                {common.range && <CommonStripe range={common.range} />}
                {parts.map(({ id, name, wavelengthMin, wavelengthMax }) => (
                  <div key={id}>
                    <span aria-hidden className="mb-1 block text-sm sm:hidden">
                      {name}
                    </span>
                    {wavelengthMin !== null && wavelengthMax !== null ? (
                      <BandTrack min={wavelengthMin} max={wavelengthMax} className="h-6 rounded-md bg-raised" />
                    ) : (
                      <span className="block h-6 rounded-md border border-dashed border-line-strong px-3 text-sm leading-[1.4rem] text-ink-soft">kein Bezug zu Licht</span>
                    )}
                  </div>
                ))}
              </div>
              <AxisTicks className="mt-2" />
            </div>
          </div>
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">Werte</h2>
        {parts.length > 1 && (
          <Button asChild variant="outline" size="small">
            <Link href={urlFor(ids, !onlyDifferences)} scroll={false} replace>
              {onlyDifferences ? 'Alle Werte zeigen' : 'Nur Unterschiede zeigen'}
            </Link>
          </Button>
        )}
      </div>

      {/* Bei vier Spalten wird es am Handy breiter als der Bildschirm. Der Rahmen ist deshalb auch mit der Tastatur rollbar. */}
      <div role="region" aria-label="Vergleichstabelle" tabIndex={0} className="relative mt-3 overflow-x-auto rounded-sm">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="align-top">
              <Label scope="col">
                <span className="sr-only">Merkmal</span>
              </Label>
              {parts.map(part => (
                <th key={part.id} scope="col" className="w-1/4 min-w-40 px-3 pb-4 font-medium">
                  <Link href={withSelection(`/bauteil/${part.id}`, ids)} className="underline decoration-line-strong decoration-1 underline-offset-4 hover:decoration-2">
                    {part.name}
                  </Link>
                  <span className="condensed mt-0.5 block text-sm font-normal text-ink-soft">{part.articleNumber}</span>
                  {part.status !== 'freigegeben' && (
                    <span className="mt-2 block">
                      <StatusBadge status={part.status} />
                    </span>
                  )}
                  <SelectionLink id={part.id} href={urlFor(toggleCompare(ids, part.id), onlyDifferences)} className="mt-1 -ml-1 inline-flex h-8 items-center gap-1 rounded-md px-1 text-sm font-normal text-ink-soft hover:text-ink">
                    <X aria-hidden className="size-4" />
                    Entfernen<span className="sr-only">: {part.name}</span>
                  </SelectionLink>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map(([label, values]) => {
              const differs = new Set(values).size > 1
              return (
                <tr key={label} className="border-t border-line">
                  <Label scope="row">{label}</Label>
                  {values.map((value, index) => (
                    <td key={parts[index]?.id} className={cn('px-3 py-2.5', !differs && 'text-ink-soft')}>
                      {value || (
                        <>
                          <span aria-hidden>–</span>
                          <span className="sr-only">trifft nicht zu</span>
                        </>
                      )}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </SelectionProvider>
  )
}

/** Erste Spalte, bleibt beim seitlichen Rollen stehen */
const Label = ({ scope, children }: { scope: 'row' | 'col'; children: ReactNode }) => (
  <th scope={scope} className="sticky left-0 z-10 w-32 min-w-28 bg-ground py-2.5 pr-3 text-sm font-normal text-ink-soft sm:min-w-48">
    {children}
  </th>
)

function CommonStripe({ range: [from, to] }: { range: [number, number] }) {
  const style = bandStyle(from, to, 0.012) as Record<'--von' | '--bis', string>
  return <span aria-hidden className="absolute -inset-y-2 z-10 rounded-md border-2 border-accent" style={{ left: `calc(${style['--von']} - 4px)`, right: `calc(100% - ${style['--bis']} - 4px)` }} />
}

function commonText({ count, range }: ReturnType<typeof commonRange>): string {
  if (range) return `Gemeinsam nutzbar von ${formatRange(...range, 'nm')}.`
  if (count > 1) return 'Kein gemeinsamer Wellenlängenbereich. Diese Bauteile passen so nicht in einen Strahlweg.'
  return 'Ab zwei Bauteilen mit Wellenlänge zeigt das Spektrum, wo sie zusammenpassen.'
}
