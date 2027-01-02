import { AxisTicks, BandTrack } from './spectrum.tsx'
import { cn } from '@/lib/cn.ts'
import { parseDecimal } from '@/lib/decimal.ts'
import type { FieldRow } from '@/lib/field-rows.ts'
import type { FormValues } from '@/lib/part-input.ts'

/** Vorher und Nachher nebeneinander, am Handy mit eigener Beschriftung je Wert. Bei einem neuen Bauteil gibt es kein Vorher. */
export function FieldDiff({ rows, isNew }: { rows: readonly FieldRow[]; isNew: boolean }) {
  const columns = isNew ? 'grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)]' : 'grid-cols-2 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1fr)]'
  return (
    <div>
      {!isNew && (
        <p aria-hidden className={cn('hidden gap-x-6 pb-1.5 text-sm text-ink-soft sm:grid', columns)}>
          <span />
          <span>Vorher</span>
          <span>Nachher</span>
        </p>
      )}
      <dl className="border-b border-line">
        {rows.map(({ label, before, after, isChanged }) => (
          <div key={label} className={cn('grid gap-x-6 gap-y-0.5 border-t border-line py-2.5', columns)}>
            <dt className={cn('text-ink-soft', !isNew && 'col-span-2 sm:col-span-1')}>{label}</dt>
            {!isNew && (
              <dd className="min-w-0 break-words text-ink-soft">
                <span className="block text-sm sm:sr-only">Vorher: </span>
                {before ?? 'ohne Angabe'}
              </dd>
            )}
            <dd className={cn('min-w-0 break-words', isChanged && 'font-medium')}>
              {!isNew && <span className="block text-sm font-normal text-ink-soft sm:sr-only">Nachher: </span>}
              {after ?? 'entfällt'}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

const bandOf = (values: FormValues | null): [number, number] | null => (values?.wavelengthMin && values.wavelengthMax ? [parseDecimal(values.wavelengthMin), parseDecimal(values.wavelengthMax)] : null)

/** Ändert sich der nutzbare Bereich, liegen beide Balken auf derselben Achse. So fällt auf, wenn jemand aus Infrarot Ultraviolett macht. */
export function BandDiff({ before, after }: { before: FormValues | null; after: FormValues | null }) {
  const old = bandOf(before)
  const next = bandOf(after)
  if (!after || old?.join() === next?.join()) return null
  return (
    <div aria-hidden className="stage grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 rounded-xl bg-ground px-4 pt-4 pb-3 text-sm text-ink">
      {old && (
        <>
          <span className="text-ink-soft">Vorher</span>
          <BandTrack min={old[0]} max={old[1]} className="h-4 rounded-sm bg-raised" />
        </>
      )}
      {next && (
        <>
          <span>{old ? 'Nachher' : 'Bereich'}</span>
          <BandTrack min={next[0]} max={next[1]} className="h-4 rounded-sm bg-raised" />
        </>
      )}
      <span />
      <AxisTicks />
    </div>
  )
}
