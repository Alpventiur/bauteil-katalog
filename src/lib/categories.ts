/**
 * Die Kategorien und ihre Merkmale stehen genau einmal, hier. Formular, Filter, Vergleich, Prüfung mit Zod und Beispieldaten lesen alle daraus.
 * In der Datenbank liegen die Merkmale als JSON in der Spalte „specs“, weil jede Kategorie andere hat.
 */
export interface Attribute {
  key: string
  label: string
  unit: string
  min: number
  max: number
  /** Wie viele Stellen nach dem Komma sinnvoll sind */
  digits: number
}

export interface Category {
  label: string
  singular: string
  attributes: readonly Attribute[]
}

export const CATEGORY_KEYS = ['linse', 'filter', 'spiegel', 'fotodiode', 'laserdiode', 'verstaerker'] as const
export type CategoryKey = (typeof CATEGORY_KEYS)[number]

export const CATEGORIES: Record<CategoryKey, Category> = {
  linse: {
    label: 'Linsen',
    singular: 'Linse',
    attributes: [
      { key: 'brennweite', label: 'Brennweite', unit: 'mm', min: 1, max: 2000, digits: 1 },
      { key: 'durchmesser', label: 'Durchmesser', unit: 'mm', min: 1, max: 300, digits: 1 },
      { key: 'reflexion', label: 'Restreflexion je Fläche', unit: '%', min: 0, max: 10, digits: 2 },
    ],
  },
  filter: {
    label: 'Filter',
    singular: 'Filter',
    attributes: [
      { key: 'halbwertsbreite', label: 'Halbwertsbreite', unit: 'nm', min: 0.1, max: 1500, digits: 1 },
      { key: 'transmission', label: 'Transmission', unit: '%', min: 1, max: 100, digits: 0 },
      { key: 'durchmesser', label: 'Durchmesser', unit: 'mm', min: 1, max: 300, digits: 1 },
    ],
  },
  spiegel: {
    label: 'Spiegel',
    singular: 'Spiegel',
    attributes: [
      { key: 'reflexionsgrad', label: 'Reflexionsgrad', unit: '%', min: 1, max: 100, digits: 2 },
      { key: 'durchmesser', label: 'Durchmesser', unit: 'mm', min: 1, max: 300, digits: 1 },
      { key: 'dicke', label: 'Dicke', unit: 'mm', min: 0.5, max: 100, digits: 1 },
    ],
  },
  fotodiode: {
    label: 'Fotodioden',
    singular: 'Fotodiode',
    attributes: [
      { key: 'empfindlichkeit', label: 'Empfindlichkeit', unit: 'A/W', min: 0.01, max: 100, digits: 2 },
      { key: 'flaeche', label: 'Aktive Fläche', unit: 'mm²', min: 0.001, max: 1000, digits: 3 },
      { key: 'anstiegszeit', label: 'Anstiegszeit', unit: 'ns', min: 0.01, max: 100000, digits: 2 },
    ],
  },
  laserdiode: {
    label: 'Laserdioden',
    singular: 'Laserdiode',
    attributes: [
      { key: 'leistung', label: 'Optische Leistung', unit: 'mW', min: 0.1, max: 10000, digits: 1 },
      { key: 'schwellstrom', label: 'Schwellstrom', unit: 'mA', min: 0.1, max: 5000, digits: 1 },
      { key: 'betriebsstrom', label: 'Betriebsstrom', unit: 'mA', min: 0.1, max: 15000, digits: 1 },
    ],
  },
  verstaerker: {
    label: 'Verstärker',
    singular: 'Verstärker',
    attributes: [
      { key: 'bandbreite', label: 'Bandbreite', unit: 'MHz', min: 0.001, max: 20000, digits: 2 },
      { key: 'rauschen', label: 'Spannungsrauschen', unit: 'nV/√Hz', min: 0.1, max: 1000, digits: 1 },
      { key: 'versorgung', label: 'Versorgung höchstens', unit: 'V', min: 1, max: 100, digits: 1 },
    ],
  },
}

export type Specs = Record<string, number>

export const isCategory = (value: string): value is CategoryKey => (CATEGORY_KEYS as readonly string[]).includes(value)
