import Link from 'next/link'
import { CompareButton } from './selection.tsx'
import { BandTrack } from './spectrum.tsx'
import { StatusBadge } from './ui/status-badge.tsx'
import { CATEGORIES } from '@/lib/categories.ts'
import { cn } from '@/lib/cn.ts'
import { formatAttribute, formatPrice, formatWavelength } from '@/lib/format.ts'
import type { Part } from '@/server/parts.ts'

/** Spalten der Liste am Rechner. Kopfzeile und Zeilen benutzen dieselbe Aufteilung. */
export const ROW_GRID = 'lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(11rem,1fr)_minmax(9.5rem,0.8fr)_5.5rem_auto] lg:gap-x-6'

interface Props {
  part: Part
  /** Zur Seite des Bauteils */
  href: string
  /** Nimmt das Bauteil in den Vergleich auf oder wieder heraus */
  compareHref: string
  isSelected: boolean
}

export function PartRow({ part, href, compareHref, isSelected }: Props) {
  const attributes = CATEGORIES[part.category].attributes.slice(0, 2)
  return (
    <li className={cn(ROW_GRID, 'relative flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line py-4', isSelected && 'bg-accent-soft/60 -mx-3 rounded-lg px-3')}>
      <div className="min-w-0 basis-full lg:basis-auto">
        <h3 className="text-base">
          <Link href={href} className="underline decoration-line-strong decoration-1 underline-offset-4 hover:decoration-2">
            {part.name}
          </Link>
        </h3>
        <p className="condensed mt-0.5 text-sm text-ink-soft">
          {part.manufacturer}, {part.articleNumber}
        </p>
        {part.status !== 'freigegeben' && (
          <div className="mt-2">
            <StatusBadge status={part.status} />
          </div>
        )}
      </div>

      <div className="basis-full lg:basis-auto">
        {part.wavelengthMin !== null && part.wavelengthMax !== null && <BandTrack min={part.wavelengthMin} max={part.wavelengthMax} className="mb-1.5" />}
        <p className="condensed text-sm text-ink-soft">{formatWavelength(part.wavelengthMin, part.wavelengthMax)}</p>
      </div>

      <dl className="flex min-w-0 basis-full flex-wrap gap-x-5 gap-y-0.5 text-sm lg:grid lg:basis-auto">
        {attributes.map(attribute => (
          <div key={attribute.key} className="flex gap-x-1.5 lg:justify-between">
            <dt className="condensed text-ink-soft">{attribute.label}</dt>
            <dd>{formatAttribute(attribute, part.specs[attribute.key])}</dd>
          </div>
        ))}
      </dl>

      <p className="flex-1 font-medium lg:text-right">{formatPrice(part.priceCents)}</p>

      <CompareButton id={part.id} name={part.name} href={compareHref} />
    </li>
  )
}
