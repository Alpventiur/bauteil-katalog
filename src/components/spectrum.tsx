import { bandStyle, percent, TICKS, toPosition } from '@/lib/spectrum.ts'
import { cn } from '@/lib/cn.ts'

/** Kleiner Balken für Listen. Alle liegen auf derselben Achse und sind deshalb untereinander vergleichbar. */
export function BandTrack({ min, max, className }: { min: number; max: number; className?: string }) {
  return (
    <span aria-hidden className={cn('relative block h-2.5 overflow-hidden rounded-[3px] bg-line/60', className)}>
      <span className="band" style={bandStyle(min, max, 0.014)} />
    </span>
  )
}

/** Beschriftung der Achse. Auf schmalen Bildschirmen nur jede zweite Zahl. */
export function AxisTicks({ only, className }: { only?: readonly number[]; className?: string }) {
  return (
    <span aria-hidden className={cn('condensed relative block h-5 text-sm text-ink-soft', className)}>
      {(only ?? TICKS).map((nm, index, all) => (
        <span
          key={nm}
          className={cn('absolute top-0', index === 0 ? '' : index === all.length - 1 ? '-translate-x-full' : '-translate-x-1/2', !only && ![200, 400, 700, 1000, 2000].includes(nm) && 'hidden sm:block')}
          style={{ left: percent(toPosition(nm)) }}
        >
          {nm}
        </span>
      ))}
    </span>
  )
}
