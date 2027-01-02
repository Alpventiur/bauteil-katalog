import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countPanelFilters, isFiltered, parseFilter, toQuery } from '../src/lib/filter.ts'
import { parsePartInput } from '../src/lib/part-input.ts'
import { commonRange } from '../src/lib/spectrum.ts'

/**
 * Prüft, was aus Adresse und Formular beim Server ankommt, ohne Datenbank und ohne Browser.
 * Beides kann jeder von Hand ändern, deshalb zählt hier vor allem, was mit Unsinn passiert.
 */
const linse = {
  name: ' Plankonvexlinse 30 mm ',
  articleNumber: 'li-pk-030-vis',
  category: 'linse',
  manufacturerId: '2',
  description: '',
  price: '24,50',
  wavelengthMin: '400',
  wavelengthMax: '700',
  temperatureMin: '-20',
  temperatureMax: '80',
  'specs.brennweite': '30',
  'specs.durchmesser': '12,7',
  'specs.reflexion': '0.4',
}

test('Filter: Die Adresse lässt sich lesen und wieder genauso schreiben', () => {
  const filter = parseFilter({ q: ' 850 ', kategorie: 'linse', 'brennweite-bis': '60,5', hersteller: ['linsental', 'brechwerk'], 'wl-von': '400', sortierung: '-preis', seite: '2', auswahl: '7,3,7' })
  assert.equal(filter.q, '850')
  assert.deepEqual(filter.merkmale, { brennweite: { von: undefined, bis: 60.5 } })
  assert.deepEqual(filter.auswahl, [7, 3])
  assert.equal(toQuery(filter), '?q=850&kategorie=linse&hersteller=linsental,brechwerk&brennweite-bis=60.5&wl-von=400&sortierung=-preis&seite=2&auswahl=7,3')
  assert.deepEqual(parseFilter(Object.fromEntries(new URLSearchParams(toQuery(filter)))), filter)
})

test('Filter: Unsinn fällt einzeln weg, der Rest bleibt gültig', () => {
  const filter = parseFilter({ kategorie: 'quatsch,filter', 'wl-von': 'abc', 'wl-bis': '99999', 'preis-bis': '1e3', status: 'geheim', sortierung: ';drop', seite: '-3', auswahl: '1,x,99999999999,2,3,4,5', hersteller: 'Robert\'); drop table' })
  assert.deepEqual(filter, { q: '', kategorie: ['filter'], hersteller: [], 'wl-von': undefined, 'wl-bis': undefined, 'preis-bis': undefined, status: undefined, sortierung: 'name', seite: 1, auswahl: [1, 2, 3, 4], merkmale: {} })
  assert.equal(toQuery(parseFilter({})), '')
})

test('Filter: Werte wie die Brennweite gelten nur, solange genau eine Kategorie gewählt ist', () => {
  assert.deepEqual(parseFilter({ kategorie: 'linse', 'brennweite-von': '50' }).merkmale, { brennweite: { von: 50, bis: undefined } })
  assert.deepEqual(parseFilter({ kategorie: 'linse,filter', 'brennweite-von': '50' }).merkmale, {})
  assert.deepEqual(parseFilter({ kategorie: 'filter', 'brennweite-von': '50' }).merkmale, {})
})

test('Filter: Eine Preisgrenze von 0 ist ein Filter wie jede andere', () => {
  const filter = parseFilter({ 'preis-bis': '0' })
  assert.equal(filter['preis-bis'], 0)
  assert.equal(isFiltered(filter), true)
  assert.equal(countPanelFilters(filter), 1)
  assert.equal(isFiltered(parseFilter({ sortierung: 'preis', seite: '2', auswahl: '1' })), false)
})

test('Formular: Gültige Angaben kommen als Zahlen an, mit Komma oder Punkt', () => {
  const { data, errors } = parsePartInput(linse)
  assert.equal(errors, null)
  assert.deepEqual(data, {
    name: 'Plankonvexlinse 30 mm',
    articleNumber: 'LI-PK-030-VIS',
    category: 'linse',
    manufacturerId: 2,
    description: '',
    price: 24.5,
    wavelengthMin: 400,
    wavelengthMax: 700,
    temperatureMin: -20,
    temperatureMax: 80,
    specs: { brennweite: 30, durchmesser: 12.7, reflexion: 0.4 },
  })
  // Ohne Bezug zu Licht bleiben beide Grenzen leer
  assert.deepEqual(parsePartInput({ ...linse, wavelengthMin: '', wavelengthMax: '' }).data?.wavelengthMin, null)
})

test('Formular: Jeder Fehler steht an seinem Feld', () => {
  const { data, errors } = parsePartInput({ ...linse, name: '', articleNumber: 'LI PK 30', price: '-1', wavelengthMax: '', temperatureMin: '90', 'specs.brennweite': '', 'specs.durchmesser': '5000' })
  assert.equal(data, null)
  assert.deepEqual(errors, {
    name: 'Bitte ausfüllen',
    articleNumber: 'Nur Buchstaben ohne Umlaute, Ziffern und Bindestriche',
    price: 'Mindestens 0',
    'specs.brennweite': 'Bitte ausfüllen',
    'specs.durchmesser': 'Höchstens 300',
  })
  // Erst wenn die einzelnen Felder stimmen, zählt ihr Verhältnis zueinander
  assert.deepEqual(parsePartInput({ ...linse, wavelengthMax: '', temperatureMin: '90' }).errors, { wavelengthMax: 'Bitte beide Grenzen angeben oder beide leer lassen', temperatureMax: 'Muss größer sein als der Anfang' })
  assert.deepEqual(parsePartInput({ ...linse, wavelengthMin: '800' }).errors, { wavelengthMax: 'Muss größer sein als der Anfang' })
})

test('Formular: Merkmale richten sich nach der Kategorie, fremde werden nicht gespeichert', () => {
  const { data, errors } = parsePartInput({ ...linse, category: 'spiegel', 'specs.reflexionsgrad': '99', 'specs.dicke': '6' })
  assert.equal(errors, null)
  assert.deepEqual(data?.specs, { reflexionsgrad: 99, durchmesser: 12.7, dicke: 6 })
  assert.deepEqual(parsePartInput({ ...linse, category: 'unbekannt' }).errors, { category: 'Bitte wählen' })
})

test('Formular: Nur gewöhnliche Zahlen, keine Schreibweisen wie 1e3 oder 0x10', () => {
  for (const price of ['1e3', '0x10', 'Infinity', '1.000,50', '12 €', '--5']) {
    assert.deepEqual(parsePartInput({ ...linse, price }).errors, { price: 'Bitte eine Zahl eingeben' }, price)
  }
  assert.equal(parsePartInput({ ...linse, price: ' 1000 ' }).data?.price, 1000)
})

test('Formular: Auch ein Feld, das leer bleiben darf, meldet auf Deutsch, was nicht passt', () => {
  assert.deepEqual(parsePartInput({ ...linse, wavelengthMin: '400,5' }).errors, { wavelengthMin: 'Bitte ohne Nachkommastellen' })
  assert.deepEqual(parsePartInput({ ...linse, wavelengthMin: '100' }).errors, { wavelengthMin: 'Mindestens 200' })
  assert.deepEqual(parsePartInput({ ...linse, wavelengthMax: 'rot' }).errors, { wavelengthMax: 'Bitte eine Zahl eingeben' })
})

test('Vergleich: Der gemeinsame Bereich ist die Überschneidung aller Bauteile mit Wellenlänge', () => {
  const part = (wavelengthMin: number | null, wavelengthMax: number | null) => ({ wavelengthMin, wavelengthMax })
  assert.deepEqual(commonRange([part(845, 855), part(600, 1050), part(350, 1100), part(null, null)]), { count: 3, range: [845, 855] })
  assert.deepEqual(commonRange([part(400, 700), part(800, 2000)]), { count: 2, range: null })
  assert.deepEqual(commonRange([part(400, 700), part(null, null)]), { count: 1, range: null })
  assert.deepEqual(commonRange([]), { count: 0, range: null })
})
