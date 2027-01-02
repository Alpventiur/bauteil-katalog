import type { CSSProperties } from 'react'

/**
 * Die Achse des Katalogs: 200 bis 2000 Nanometer, logarithmisch.
 * So bekommt das sichtbare Licht knapp ein Drittel der Breite statt nur ein Fünftel.
 */
export const AXIS_MIN = 200
export const AXIS_MAX = 2000
export const TICKS = [200, 300, 400, 500, 600, 700, 800, 1000, 1200, 1500, 2000] as const
/** Grenzen des sichtbaren Lichts */
export const VISIBLE = [380, 750] as const

/** Wellenlänge zu Lage auf der Achse, 0 bis 1 */
export const toPosition = (nm: number): number => Math.min(1, Math.max(0, Math.log(nm / AXIS_MIN) / Math.log(AXIS_MAX / AXIS_MIN)))

export const fromPosition = (position: number): number => Math.round(AXIS_MIN * (AXIS_MAX / AXIS_MIN) ** position)

/** Gerundet, damit Server und Browser denselben Text erzeugen */
export const percent = (value: number): string => `${(value * 100).toFixed(2)}%`

/** Lage eines Bereichs als CSS-Werte. Sehr schmale Bereiche bekommen eine Mindestbreite, sonst wären sie unsichtbar. */
export function bandStyle(min: number, max: number, minWidth = 0.006): CSSProperties {
  let from = toPosition(min)
  let to = toPosition(max)
  if (to - from < minWidth) {
    const middle = (from + to) / 2
    from = Math.max(0, middle - minWidth / 2)
    to = Math.min(1, from + minWidth)
  }
  return { '--von': percent(from), '--bis': percent(to) } as CSSProperties
}

/** In welchem Bereich arbeiten alle zusammen? Bauteile ohne Wellenlänge spielen keine Rolle. */
export function commonRange(parts: readonly { wavelengthMin: number | null; wavelengthMax: number | null }[]): { count: number; range: [number, number] | null } {
  const bands = parts.flatMap(part => (part.wavelengthMin !== null && part.wavelengthMax !== null ? [[part.wavelengthMin, part.wavelengthMax] as const] : []))
  const from = Math.max(...bands.map(([min]) => min))
  const to = Math.min(...bands.map(([, max]) => max))
  return { count: bands.length, range: bands.length > 1 && from <= to ? [from, to] : null }
}
