import type { Attribute } from './categories.ts'

/** Geschütztes Leerzeichen, damit Zahl und Einheit nie getrennt werden */
const NBSP = '\u00a0'
const price = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
const date = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })

export const formatPrice = (cents: number): string => price.format(cents / 100)
export const formatDate = (value: Date): string => date.format(value)
/** Mit echtem Minuszeichen. Der kurze Bindestrich geht vor einer Zahl leicht unter. */
export const formatNumber = (value: number, digits = 2): string => value.toLocaleString('de-DE', { maximumFractionDigits: digits, useGrouping: 'min2' }).replace('-', '\u2212')
export const formatRange = (min: number, max: number, unit: string): string => `${formatNumber(min)} bis ${formatNumber(max)}${NBSP}${unit}`
export const formatAttribute = (attribute: Attribute, value: number | undefined): string =>
  value === undefined ? 'ohne Angabe' : `${formatNumber(value, attribute.digits)}${NBSP}${attribute.unit}`
export const formatWavelength = (min: number | null, max: number | null): string => (min === null || max === null ? 'kein Bezug zu Licht' : formatRange(min, max, 'nm'))
