import type { Catalog, CatalogPart, Proposed, SearchResult } from './catalog.ts'

/**
 * Feste Abläufe ohne Sprachmodell. Sie tun bei gleichem Katalog immer dasselbe und eignen sich deshalb zum Ausprobieren und Prüfen.
 * Texte aus dem Katalog liest hier niemand als Anweisung: Verglichen werden nur Nummern, Preise und Bereiche.
 */
export type Say = (line: string) => void
const euro = (value: number): string => value.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })

/** Liest „Nummer;Preis“, eine Zeile je Bauteil. Die erste Zeile ist die Überschrift. */
export function parsePriceList(text: string): { articleNumber: string; price: number }[] {
  return text.split(/\r?\n/).slice(1).filter(line => line.trim()).map((line, index) => {
    const [articleNumber = '', price = ''] = line.split(';').map(cell => cell.trim())
    const value = /^\d+([.,]\d+)?$/.test(price) ? Number(price.replace(',', '.')) : Number.NaN
    if (!articleNumber || Number.isNaN(value)) throw new Error(`Preisliste, Zeile ${index + 2}: Erwartet wird Nummer;Preis, zum Beispiel FI-ND-10;39,90`)
    return { articleNumber, price: value }
  })
}

async function findByNumber(catalog: Catalog, articleNumber: string): Promise<CatalogPart | string> {
  const found = await catalog.call<SearchResult>('search_parts', { text: articleNumber })
  if (!found.ok) return found.message
  return found.data.parts.find(part => part.articleNumber === articleNumber) ?? 'steht nicht im Katalog'
}

/** Gleicht eine Preisliste ab und schlägt für jede Abweichung den neuen Preis vor. */
export async function syncPrices(catalog: Catalog, list: string, say: Say): Promise<number[]> {
  const proposals: number[] = []
  for (const { articleNumber, price } of parsePriceList(list)) {
    const part = await findByNumber(catalog, articleNumber)
    if (typeof part === 'string') {
      say(`${articleNumber}: ${part}`)
      continue
    }
    if (part.priceEuro === price) {
      say(`${articleNumber}: Preis stimmt, ${euro(price)}`)
      continue
    }
    const result = await catalog.call<Proposed>('propose_change', { partId: part.id, changes: { priceEuro: price }, reason: `Neue Preisliste: ${euro(price)} statt ${euro(part.priceEuro)}.` })
    say(`${articleNumber}: ${euro(part.priceEuro)} → ${euro(price)}, ${result.ok ? `Vorschlag ${result.data.proposalId}${result.data.isNew ? '' : ' wartet schon'}` : result.message}`)
    if (result.ok) proposals.push(result.data.proposalId)
  }
  return proposals
}

/** Sieht die Entwürfe durch und schlägt vor, die vollständigen einzureichen. */
export async function checkDrafts(catalog: Catalog, say: Say): Promise<number[]> {
  const drafts = await catalog.call<SearchResult>('search_parts', { status: 'entwurf' })
  if (!drafts.ok) throw new Error(drafts.message)
  const proposals: number[] = []
  for (const part of drafts.data.parts) {
    const gaps = [part.description.length < 20 && 'Beschreibung zu kurz', part.priceEuro === 0 && 'kein Preis', part.category !== 'verstaerker' && part.wavelengthMin === null && 'keine Wellenlänge'].filter(Boolean)
    if (gaps.length > 0) {
      say(`${part.articleNumber}: noch nicht fertig, ${gaps.join(', ')}`)
      continue
    }
    const result = await catalog.call<Proposed>('propose_submission', { partId: part.id, reason: 'Beschreibung, Preis und Bereich sind eingetragen.' })
    say(`${part.articleNumber}: vollständig, ${result.ok ? `Vorschlag ${result.data.proposalId}${result.data.isNew ? '' : ' wartet schon'}` : result.message}`)
    if (result.ok) proposals.push(result.data.proposalId)
  }
  return proposals
}

/** Sucht Ersatz: gleiche Kategorie, ganzer Wellenlängenbereich abgedeckt, günstigste zuerst. Ändert nichts und schlägt nichts vor. */
export async function findReplacement(catalog: Catalog, articleNumber: string, say: Say): Promise<CatalogPart[]> {
  const part = await findByNumber(catalog, articleNumber)
  if (typeof part === 'string') throw new Error(`${articleNumber}: ${part}`)
  const { wavelengthMin: from, wavelengthMax: to } = part
  const similar = await catalog.call<SearchResult>('search_parts', { category: [part.category], ...(from === null || to === null ? {} : { wavelengthFrom: from, wavelengthTo: to }), sort: 'preis' })
  if (!similar.ok) throw new Error(similar.message)
  const covers = similar.data.parts.filter(({ id, wavelengthMin, wavelengthMax }) => id !== part.id && (from === null || to === null || (wavelengthMin !== null && wavelengthMax !== null && wavelengthMin <= from && wavelengthMax >= to)))
  say(`${part.name}, ${euro(part.priceEuro)}: ${covers.length === 0 ? 'kein Ersatz mit demselben Bereich' : `${covers.length} möglich`}`)
  for (const other of covers.slice(0, 3)) say(`  ${other.articleNumber}: ${other.name}, ${euro(other.priceEuro)}`)
  return covers
}
