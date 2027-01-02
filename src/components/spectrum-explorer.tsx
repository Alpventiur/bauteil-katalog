'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { AxisTicks } from './spectrum.tsx'
import { withSelection } from '@/lib/selection.ts'
import { AXIS_MAX, AXIS_MIN, bandStyle, fromPosition, percent, toPosition, VISIBLE } from '@/lib/spectrum.ts'
import { cn } from '@/lib/cn.ts'

interface Band {
  id: number
  name: string
  wavelengthMin: number
  wavelengthMax: number
  hit: boolean
}

interface Props {
  bands: readonly Band[]
  from: number | undefined
  to: number | undefined
  /** Vergleichsauswahl, damit sie beim Öffnen eines Bauteils erhalten bleibt */
  selection: readonly number[]
  summary: string
}

const STEPS = 1000

/**
 * Der Katalog als Bild: ein Balken je Bauteil, darunter zwei Regler für den gesuchten Bereich.
 * Die Regler sind echte Eingabefelder (type=range) und mit den Pfeiltasten bedienbar, die Zahlenfelder daneben gehen auch.
 */
export function SpectrumExplorer({ bands, from, to, selection, summary }: Props) {
  const router = useRouter()
  const stage = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<Band | null>(null)
  const [range, setRange] = useState({ from: from?.toString() ?? '', to: to?.toString() ?? '' })

  // „Filter zurücksetzen“ und „Zurück“ im Browser setzen das Formular zurück (filter-form.tsx). Die Regler ziehen dann mit.
  useEffect(() => {
    const form = stage.current?.closest('form')
    const follow = () => setRange({ from: from?.toString() ?? '', to: to?.toString() ?? '' })
    form?.addEventListener('reset', follow)
    return () => form?.removeEventListener('reset', follow)
  }, [from, to])

  const position = (text: string, fallback: number) => Math.round(toPosition(Number(text) || fallback) * STEPS)
  const low = position(range.from, AXIS_MIN)
  const high = position(range.to, AXIS_MAX)
  const slide = (side: 'from' | 'to', value: number) => {
    const next = side === 'from' ? Math.min(value, high - 5) : Math.max(value, low + 5)
    const isOpen = side === 'from' ? next <= 0 : next >= STEPS
    setRange({ ...range, [side]: isOpen ? '' : String(fromPosition(next / STEPS)) })
  }

  const bandAt = (event: MouseEvent<HTMLElement>): Band | null => {
    const box = event.currentTarget.getBoundingClientRect()
    return bands[Math.floor(((event.clientY - box.top) / box.height) * bands.length)] ?? null
  }

  return (
    <div ref={stage} className="stage overflow-hidden rounded-2xl bg-surface px-4 pt-4 pb-5 text-ink sm:px-6">
      <p aria-hidden className="flex min-h-6 flex-wrap justify-between gap-x-6 text-sm">
        {active ? (
          <>
            <strong className="font-semibold">{active.name}</strong>
            <span>
              {active.wavelengthMin} bis {active.wavelengthMax}&nbsp;nm
            </span>
          </>
        ) : (
          <span className="text-ink-soft">{summary}</span>
        )}
      </p>

      <div className="relative mt-3" style={{ '--low': `${low / 10}%`, '--high': `${high / 10}%` } as CSSProperties}>
        <div
          role="img"
          aria-label={`Spektrum von 200 bis 2000 Nanometer. ${summary}`}
          className="relative cursor-pointer"
          onPointerMove={event => event.pointerType === 'mouse' && setActive(bandAt(event))}
          onPointerLeave={() => setActive(null)}
          onClick={event => {
            const band = bandAt(event)
            if (band) router.push(withSelection(`/bauteil/${band.id}`, selection))
          }}
        >
          {/* Hinterlegt ist der Bereich, den das Auge sieht */}
          <span className="absolute inset-y-0 bg-raised" style={{ left: percent(toPosition(VISIBLE[0])), right: percent(1 - toPosition(VISIBLE[1])) }} />
          {bands.map(band => (
            <span key={band.id} className="relative block h-[4px] sm:h-[5px]">
              <span
                className={cn('band transition-opacity duration-300', active ? (active.id === band.id ? 'opacity-100' : 'opacity-25') : band.hit ? 'opacity-100' : 'opacity-15')}
                style={{ ...bandStyle(band.wavelengthMin, band.wavelengthMax), bottom: active?.id === band.id ? 0 : 2 }}
              />
            </span>
          ))}
          <span className="pointer-events-none absolute inset-y-0 left-0 w-(--low) border-r border-accent bg-surface/75" hidden={low <= 0} />
          <span className="pointer-events-none absolute inset-y-0 right-0 left-(--high) border-l border-accent bg-surface/75" hidden={high >= STEPS} />
        </div>

        <div className="relative mt-2 h-7">
          <span className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
          <span className="absolute top-1/2 right-[calc(100%-var(--high))] left-(--low) h-[3px] -translate-y-1/2 bg-accent" />
          <input className="wave-range" type="range" min={0} max={STEPS} value={low} aria-label="Wellenlänge von" aria-valuetext={`${range.from || AXIS_MIN} Nanometer`} onChange={event => slide('from', event.target.valueAsNumber)} />
          <input className="wave-range" type="range" min={0} max={STEPS} value={high} aria-label="Wellenlänge bis" aria-valuetext={`${range.to || AXIS_MAX} Nanometer`} onChange={event => slide('to', event.target.valueAsNumber)} />
        </div>
        <AxisTicks className="mt-1.5" />
      </div>

      <fieldset className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <legend className="sr-only">Wellenlänge in Nanometern</legend>
        <span aria-hidden className="hidden sm:block">
          Wellenlänge
        </span>
        <span aria-hidden>von</span>
        <WaveInput name="wl-von" label="Wellenlänge von, Zahl in Nanometern" placeholder="200" value={range.from} onChange={value => setRange({ ...range, from: value })} />
        <span aria-hidden>bis</span>
        <WaveInput name="wl-bis" label="Wellenlänge bis, Zahl in Nanometern" placeholder="2000" value={range.to} onChange={value => setRange({ ...range, to: value })} />
        <span aria-hidden>nm</span>
      </fieldset>
    </div>
  )
}

function WaveInput({ label, onChange, ...props }: { name: string; label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return (
    <input
      {...props}
      aria-label={label}
      inputMode="numeric"
      autoComplete="off"
      onChange={event => onChange(event.target.value.replace(/\D/g, '').slice(0, 4))}
      className="h-9 w-20 rounded-lg border border-line-strong bg-raised px-3 text-base placeholder:text-ink-soft hover:border-ink"
    />
  )
}
