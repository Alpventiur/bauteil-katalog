import { z } from 'zod'
import { CATEGORIES, CATEGORY_KEYS } from './categories.ts'
import { parseDecimal } from './decimal.ts'
import { STATUSES } from './roles.ts'
import { parseSelection } from './selection.ts'
import { AXIS_MAX, AXIS_MIN } from './spectrum.ts'

/**
 * Suche und Filter stehen vollständig in der Adresse. Ein Link zeigt deshalb jedem dieselbe Auswahl, und „Zurück“ im Browser funktioniert.
 * Adressen kann jeder von Hand ändern: Unsinnige Werte fallen einzeln weg, statt eine Fehlerseite auszulösen.
 */
export const PAGE_SIZE = 20

export const SORTS = { name: 'Name', preis: 'Preis aufsteigend', '-preis': 'Preis absteigend', wellenlaenge: 'Wellenlänge', neu: 'Zuletzt geändert' } as const
export type Sort = keyof typeof SORTS

export type RawParams = Record<string, string | string[] | undefined>

const single = z.preprocess(value => (Array.isArray(value) ? value[0] : value), z.string())
/** „a,b“ oder mehrfach „a“ und „b“, wie es ein Formular ohne JavaScript schickt */
const many = z.preprocess(value => (Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []), z.array(z.string()))
const manyOf = <T extends string>(allowed: readonly T[]) => many.transform(values => allowed.filter(value => values.includes(value)))
/** Zahl mit Komma oder Punkt. Leer heißt „keine Grenze“. */
const limit = (min: number, max: number) => single.transform(value => (value.trim() === '' ? undefined : parseDecimal(value))).pipe(z.number().min(min).max(max).optional()).catch(undefined)

const base = z.object({
  q: single.transform(value => value.trim().slice(0, 80)).catch(''),
  kategorie: manyOf(CATEGORY_KEYS).catch([]),
  hersteller: many.transform(values => values.filter(value => /^[a-z0-9-]{1,40}$/.test(value)).slice(0, 20)).catch([]),
  'wl-von': limit(AXIS_MIN, AXIS_MAX),
  'wl-bis': limit(AXIS_MIN, AXIS_MAX),
  'preis-bis': limit(0, 1_000_000),
  status: single.pipe(z.enum(STATUSES)).optional().catch(undefined),
  sortierung: single.pipe(z.enum(Object.keys(SORTS) as [Sort, ...Sort[]])).catch('name'),
  seite: single.transform(Number).pipe(z.number().int().min(1).max(1000)).catch(1),
  auswahl: many.transform(parseSelection).catch([]),
})

export type Filter = z.infer<typeof base> & {
  /** Wertebereiche der Merkmale, zum Beispiel Brennweite. Gibt es nur, wenn genau eine Kategorie gewählt ist. */
  merkmale: Record<string, { von?: number; bis?: number }>
}

export function parseFilter(params: RawParams): Filter {
  const filter = base.parse(params)
  const merkmale: Filter['merkmale'] = {}
  const [only, ...others] = filter.kategorie
  if (only && others.length === 0) {
    for (const { key, max } of CATEGORIES[only].attributes) {
      const range = limit(0, max)
      const von = range.parse(params[`${key}-von`])
      const bis = range.parse(params[`${key}-bis`])
      if (von !== undefined || bis !== undefined) merkmale[key] = { von, bis }
    }
  }
  return { ...filter, merkmale }
}

/** Baut die Adresse zu einem Filter. Was der Voreinstellung entspricht, bleibt weg, damit Links kurz sind. */
export function toQuery(filter: Filter): string {
  const query = new URLSearchParams()
  const set = (key: string, value: string | number | undefined) => {
    if (value !== undefined && value !== '') query.set(key, String(value))
  }
  set('q', filter.q)
  set('kategorie', filter.kategorie.join(','))
  set('hersteller', filter.hersteller.join(','))
  for (const [key, { von, bis }] of Object.entries(filter.merkmale)) {
    set(`${key}-von`, von)
    set(`${key}-bis`, bis)
  }
  set('wl-von', filter['wl-von'])
  set('wl-bis', filter['wl-bis'])
  set('preis-bis', filter['preis-bis'])
  set('status', filter.status)
  if (filter.sortierung !== 'name') set('sortierung', filter.sortierung)
  if (filter.seite > 1) set('seite', filter.seite)
  set('auswahl', filter.auswahl.join(','))
  // Kommas sind in Adressen erlaubt und lesen sich besser als %2C.
  const text = query.toString().replaceAll('%2C', ',')
  return text ? `?${text}` : ''
}

/** Wie viele Filter im Bereich neben der Liste gesetzt sind. Eine Grenze von 0 zählt mit, deshalb der Vergleich mit undefined. */
export const countPanelFilters = (filter: Filter): number =>
  [filter.kategorie.length > 0, filter.hersteller.length > 0, filter['preis-bis'] !== undefined, filter.status !== undefined, Object.keys(filter.merkmale).length > 0].filter(Boolean).length

/** Ist außer Sortierung, Seite und Vergleichsauswahl etwas eingestellt? */
export const isFiltered = (filter: Filter): boolean =>
  filter.q !== '' || filter['wl-von'] !== undefined || filter['wl-bis'] !== undefined || countPanelFilters(filter) > 0
