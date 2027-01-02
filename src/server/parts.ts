import 'server-only'
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, lte, or, sql, type SQL } from 'drizzle-orm'
import { withAccess, type Transaction } from '@/db/access.ts'
import { dbFor } from '@/db/client.ts'
import { manufacturer, part, partEvent, workgroup } from '@/db/schema.ts'
import { PAGE_SIZE, type Filter, type Sort } from '@/lib/filter.ts'
import { MAX_COMPARE } from '@/lib/selection.ts'
import type { Access, Status } from '@/lib/roles.ts'

/**
 * Alle lesenden Abfragen des Katalogs.
 *
 * Hier steht absichtlich nirgends „nur Freigegebenes“ oder „nur die eigene Gruppe“. Darum kümmert sich die Datenbank
 * mit ihren Zugriffsregeln (src/db/schema.ts). Eine vergessene Bedingung kann so nichts verraten.
 */
const columns = {
  id: part.id,
  articleNumber: part.articleNumber,
  name: part.name,
  description: part.description,
  category: part.category,
  status: part.status,
  wavelengthMin: part.wavelengthMin,
  wavelengthMax: part.wavelengthMax,
  priceCents: part.priceCents,
  temperatureMin: part.temperatureMin,
  temperatureMax: part.temperatureMax,
  specs: part.specs,
  version: part.version,
  updatedAt: part.updatedAt,
  manufacturerId: part.manufacturerId,
  manufacturer: manufacturer.name,
  workgroupId: part.workgroupId,
  workgroup: workgroup.name,
}

const selectParts = (tx: Transaction) =>
  tx.select(columns).from(part).innerJoin(manufacturer, eq(manufacturer.id, part.manufacturerId)).innerJoin(workgroup, eq(workgroup.id, part.workgroupId))

export type Part = Awaited<ReturnType<typeof selectParts>>[number]

const ORDER: Record<Sort, SQL[]> = {
  name: [asc(part.name)],
  preis: [asc(part.priceCents)],
  '-preis': [desc(part.priceCents)],
  wellenlaenge: [sql`${part.wavelengthMin} asc nulls last`, asc(part.wavelengthMax)],
  neu: [desc(part.updatedAt)],
}

/** Jedes Wort muss irgendwo vorkommen. Platzhalter wie % werden wörtlich genommen. */
const matchesText = (text: string): SQL[] =>
  text.split(/\s+/).filter(Boolean).slice(0, 6).flatMap(word => {
    const pattern = `%${word.replace(/[\\%_]/g, '\\$&')}%`
    return or(ilike(part.name, pattern), ilike(part.articleNumber, pattern), ilike(part.description, pattern), ilike(manufacturer.name, pattern), ilike(sql`${part.category}::text`, pattern)) ?? []
  })

function conditions(filter: Filter): SQL {
  const list: (SQL | undefined)[] = [
    ...matchesText(filter.q),
    filter.kategorie.length ? inArray(part.category, filter.kategorie) : undefined,
    filter.hersteller.length ? inArray(manufacturer.slug, filter.hersteller) : undefined,
    // Bereiche, die sich mit dem gesuchten überschneiden
    filter['wl-von'] === undefined ? undefined : gte(part.wavelengthMax, filter['wl-von']),
    filter['wl-bis'] === undefined ? undefined : lte(part.wavelengthMin, filter['wl-bis']),
    filter['preis-bis'] === undefined ? undefined : lte(part.priceCents, Math.round(filter['preis-bis'] * 100)),
    filter.status ? eq(part.status, filter.status) : undefined,
    ...Object.entries(filter.merkmale).flatMap(([key, { von, bis }]) => {
      const value = sql`(${part.specs} ->> ${key})::numeric`
      return [von === undefined ? undefined : sql`${value} >= ${von}`, bis === undefined ? undefined : sql`${value} <= ${bis}`]
    }),
  ]
  return and(...list) ?? sql`true`
}

export interface Band {
  id: number
  name: string
  wavelengthMin: number
  wavelengthMax: number
  hit: boolean
}

/** Eine Seite Treffer mit Anzahl, für den Katalog und für das Werkzeug „search_parts“ der Agenten */
export async function findParts(tx: Transaction, filter: Filter) {
  const where = conditions(filter)
  const [totals] = await tx
    .select({ visible: count(), hits: sql<number>`count(*) filter (where ${where})::int` })
    .from(part)
    .innerJoin(manufacturer, eq(manufacturer.id, part.manufacturerId))
  const hits = totals?.hits ?? 0
  const pages = Math.max(1, Math.ceil(hits / PAGE_SIZE))
  const page = Math.min(filter.seite, pages)
  const rows = await selectParts(tx).where(where).orderBy(...ORDER[filter.sortierung], asc(part.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE)
  return { rows, hits, visible: totals?.visible ?? 0, page, pages }
}

/** Alles für die Katalogseite in einer Transaktion: Treffer, Anzahl, Spektrum und die zum Vergleich gewählten Bauteile. */
export function loadCatalog(access: Access, filter: Filter) {
  return withAccess(dbFor(access), access, async tx => {
    const where = conditions(filter)
    const found = await findParts(tx, filter)
    const bands = await tx
      .select({ id: part.id, name: part.name, wavelengthMin: sql<number>`${part.wavelengthMin}`, wavelengthMax: sql<number>`${part.wavelengthMax}`, hit: sql<boolean>`${where}` })
      .from(part)
      .innerJoin(manufacturer, eq(manufacturer.id, part.manufacturerId))
      .where(isNotNull(part.wavelengthMin))
      .orderBy(asc(part.wavelengthMin), asc(part.wavelengthMax), asc(part.id))
    const manufacturers = await listManufacturers(tx)
    const selected = await selectedParts(tx, filter.auswahl)
    return { ...found, bands: bands satisfies Band[], manufacturers, selected }
  })
}

export const listManufacturers = (tx: Transaction) => tx.select().from(manufacturer).orderBy(asc(manufacturer.name))
export const listWorkgroups = (tx: Transaction) => tx.select().from(workgroup).orderBy(asc(workgroup.name))

/** In der Reihenfolge, in der sie gewählt wurden. Nicht sichtbare fallen einfach weg. */
export async function selectedParts(tx: Transaction, ids: readonly number[]): Promise<Part[]> {
  if (ids.length === 0) return []
  const rows = await selectParts(tx).where(inArray(part.id, [...ids]))
  return ids.flatMap(id => rows.find(row => row.id === id) ?? [])
}

export const loadSelection = (access: Access, ids: readonly number[]): Promise<Part[]> => withAccess(dbFor(access), access, tx => selectedParts(tx, ids))

/** Ein stimmiges Beispiel für den leeren Vergleich: Quelle, Linse, Filter und Empfänger bei 850 nm. */
export const loadExampleSelection = (access: Access): Promise<number[]> =>
  withAccess(dbFor(access), access, async tx => {
    const path = ['LD-850-030', 'LI-AS-008-NIR', 'FI-BP-850-10', 'PD-SI-001']
    const rows = await tx.select({ id: part.id, articleNumber: part.articleNumber }).from(part).where(inArray(part.articleNumber, path))
    return path.flatMap(number => rows.find(row => row.articleNumber === number)?.id ?? []).slice(0, MAX_COMPARE)
  })

export const loadPart = (access: Access, id: number) =>
  withAccess(dbFor(access), access, async tx => {
    const [found] = await selectParts(tx).where(eq(part.id, id))
    if (!found) return null
    // Gäste bekommen hier eine leere Liste, wieder ohne eigene Bedingung.
    const events = await tx.select().from(partEvent).where(eq(partEvent.partId, id)).orderBy(desc(partEvent.id))
    return { part: found, events }
  })

export const loadWorkspace = (access: Access, workgroupId: number) =>
  withAccess(dbFor(access), access, tx => selectParts(tx).where(eq(part.workgroupId, workgroupId)).orderBy(desc(part.updatedAt), asc(part.name)))

export const loadByStatus = (access: Access, status: Status) => withAccess(dbFor(access), access, tx => selectParts(tx).where(eq(part.status, status)).orderBy(asc(part.updatedAt)))

export const countSubmitted = (access: Access) =>
  withAccess(dbFor(access), access, async tx => (await tx.select({ value: count() }).from(part).where(eq(part.status, 'eingereicht')))[0]?.value ?? 0)

export const loadFormOptions = (access: Access) =>
  withAccess(dbFor(access), access, async tx => ({
    manufacturers: (await listManufacturers(tx)).map(({ id, name }) => ({ id, name })),
    workgroups: await listWorkgroups(tx),
  }))

/** Für die Schnittstelle und das Suchfeld im Vergleich */
export const searchParts = (access: Access, { q, limit }: { q: string; limit: number }) =>
  withAccess(dbFor(access), access, tx => selectParts(tx).where(and(...matchesText(q))).orderBy(asc(part.name), asc(part.id)).limit(limit))
