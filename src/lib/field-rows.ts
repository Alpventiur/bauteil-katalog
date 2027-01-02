import { CATEGORIES, isCategory } from './categories.ts'
import { parseDecimal } from './decimal.ts'
import { formatAttribute, formatPrice, formatRange, formatWavelength } from './format.ts'
import type { FormValues } from './part-input.ts'

/** Eine Zeile der Gegenüberstellung. Fehlt eine Seite, gab oder gibt es die Angabe dort nicht. */
export interface FieldRow {
  label: string
  before: string | null
  after: string | null
  isChanged: boolean
}

const numberOf = (text: string | undefined): number | null => (text ? parseDecimal(text) : null)

/** Ein Stand in denselben Worten und Einheiten wie auf der Seite des Bauteils */
function describe(values: FormValues, manufacturers: ReadonlyMap<string, string>): Map<string, string> {
  const category = values.category && isCategory(values.category) ? CATEGORIES[values.category] : null
  return new Map([
    ['Name', values.name ?? ''],
    ['Nummer', values.articleNumber ?? ''],
    ['Kategorie', category?.singular ?? ''],
    ['Hersteller', manufacturers.get(values.manufacturerId ?? '') ?? 'unbekannt'],
    ['Beschreibung', values.description || 'leer'],
    ['Preis', formatPrice(Math.round((numberOf(values.price) ?? 0) * 100))],
    ...(category?.attributes ?? []).map((attribute): [string, string] => [attribute.label, formatAttribute(attribute, numberOf(values[`specs.${attribute.key}`]) ?? undefined)]),
    ['Wellenlänge', formatWavelength(numberOf(values.wavelengthMin), numberOf(values.wavelengthMax))],
    ['Temperatur im Betrieb', formatRange(numberOf(values.temperatureMin) ?? 0, numberOf(values.temperatureMax) ?? 0, '°C')],
  ])
}

export function fieldRows(before: FormValues | null, after: FormValues, manufacturers: ReadonlyMap<string, string>): FieldRow[] {
  const old = before ? describe(before, manufacturers) : new Map<string, string>()
  const next = describe(after, manufacturers)
  return [...new Set([...next.keys(), ...old.keys()])].map(label => ({
    label,
    before: old.get(label) ?? null,
    after: next.get(label) ?? null,
    isChanged: old.get(label) !== next.get(label),
  }))
}
