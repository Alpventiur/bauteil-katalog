import { z } from 'zod'
import { CATEGORIES, CATEGORY_KEYS, isCategory, type Specs } from './categories.ts'
import { parseDecimal } from './decimal.ts'

/** Prüft das Formular „Bauteil“ auf dem Server. Zahlen dürfen mit Komma oder Punkt kommen. */
const required = 'Bitte ausfüllen'
const text = (max: number) => z.string({ error: required }).trim().min(1, required).max(max, `Höchstens ${max} Zeichen`)
const decimal = (min: number, max: number) =>
  z
    .string({ error: required })
    .trim()
    .min(1, required)
    .transform(parseDecimal)
    .pipe(z.number({ error: 'Bitte eine Zahl eingeben' }).min(min, `Mindestens ${min.toLocaleString('de-DE')}`).max(max, `Höchstens ${max.toLocaleString('de-DE')}`))
const whole = (min: number, max: number) => decimal(min, max).pipe(z.number().int('Bitte ohne Nachkommastellen'))
/** Ein leeres Feld heißt „keine Angabe“. Ist etwas eingetragen, gelten dieselben Meldungen wie bei einem Pflichtfeld. */
const optionalWhole = (min: number, max: number) => z.preprocess(value => (typeof value === 'string' && value.trim() === '' ? null : value), whole(min, max).nullable())

const base = z.object({
  name: text(120),
  articleNumber: text(40).regex(/^[A-Za-z0-9-]+$/, 'Nur Buchstaben ohne Umlaute, Ziffern und Bindestriche').transform(value => value.toUpperCase()),
  category: z.enum(CATEGORY_KEYS, { error: 'Bitte wählen' }),
  manufacturerId: whole(1, 2 ** 31 - 1),
  description: z.string().trim().max(600, 'Höchstens 600 Zeichen').default(''),
  wavelengthMin: optionalWhole(200, 2000),
  wavelengthMax: optionalWhole(200, 2000),
  price: decimal(0, 1_000_000),
  temperatureMin: whole(-273, 500),
  temperatureMax: whole(-273, 500),
})

export type PartInput = z.infer<typeof base> & { specs: Specs }
export type FormErrors = Record<string, string>
export type FormValues = Record<string, string>

const shown = (value: number | null): string => value?.toString().replace('.', ',') ?? ''

/** Der Rückweg: ein Bauteil so, wie es im Formular stünde. Auch Vorschläge von Agenten liegen in dieser Form vor und gehen durch dieselbe Prüfung. */
export const toFormValues = (fields: PartInput): FormValues => ({
  name: fields.name,
  articleNumber: fields.articleNumber,
  category: fields.category,
  manufacturerId: shown(fields.manufacturerId),
  description: fields.description,
  price: shown(fields.price),
  wavelengthMin: shown(fields.wavelengthMin),
  wavelengthMax: shown(fields.wavelengthMax),
  temperatureMin: shown(fields.temperatureMin),
  temperatureMax: shown(fields.temperatureMax),
  ...Object.fromEntries(Object.entries(fields.specs).map(([key, value]) => [`specs.${key}`, shown(value)])),
})

export function parsePartInput(values: FormValues): { data: PartInput; errors: null } | { data: null; errors: FormErrors } {
  const errors: FormErrors = {}
  const note = (error: z.ZodError, field?: string) => {
    for (const issue of error.issues) errors[field ?? String(issue.path[0])] ??= issue.message
  }

  const result = base.safeParse(values)
  if (!result.success) note(result.error)

  // Welche Merkmale nötig sind, hängt von der Kategorie ab.
  const specs: Specs = {}
  if (values.category && isCategory(values.category)) {
    for (const { key, min, max } of CATEGORIES[values.category].attributes) {
      const value = decimal(min, max).safeParse(values[`specs.${key}`] ?? '')
      if (value.success) specs[key] = value.data
      else note(value.error, `specs.${key}`)
    }
  }

  if (result.success) {
    const { wavelengthMin, wavelengthMax, temperatureMin, temperatureMax } = result.data
    if ((wavelengthMin === null) !== (wavelengthMax === null)) errors[wavelengthMin === null ? 'wavelengthMin' : 'wavelengthMax'] = 'Bitte beide Grenzen angeben oder beide leer lassen'
    else if (wavelengthMin !== null && wavelengthMax !== null && wavelengthMin > wavelengthMax) errors.wavelengthMax = 'Muss größer sein als der Anfang'
    if (temperatureMin > temperatureMax) errors.temperatureMax = 'Muss größer sein als der Anfang'
    if (Object.keys(errors).length === 0) return { data: { ...result.data, specs }, errors: null }
  }
  return { data: null, errors }
}
