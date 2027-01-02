import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import Link from 'next/link'
import { FilterForm } from '@/components/filter-form.tsx'
import { FilterPanel } from '@/components/filter-panel.tsx'
import { Filters } from '@/components/filters.tsx'
import { PartRow, ROW_GRID } from '@/components/part-row.tsx'
import { SelectionLink, SelectionProvider } from '@/components/selection.tsx'
import { SpectrumExplorer } from '@/components/spectrum-explorer.tsx'
import { AxisTicks } from '@/components/spectrum.tsx'
import { Button } from '@/components/ui/button.tsx'
import { Input, Select } from '@/components/ui/field.tsx'
import { cn } from '@/lib/cn.ts'
import { countPanelFilters, isFiltered, parseFilter, SORTS, toQuery, type Filter } from '@/lib/filter.ts'
import { toggleCompare, withSelection } from '@/lib/selection.ts'
import { getAccess } from '@/server/access.ts'
import { loadCatalog } from '@/server/parts.ts'

/**
 * Der Katalog. Eine Server Component: Sie liest die Adresse, fragt die Datenbank und schickt fertiges HTML.
 * Abfragen und Zugriffsrechte bleiben auf dem Server, im Browser kommt davon nichts an.
 */
export default async function CatalogPage({ searchParams }: PageProps<'/'>) {
  const filter = parseFilter(await searchParams)
  const access = await getAccess()
  const { rows, hits, visible, page, pages, bands, manufacturers, selected } = await loadCatalog(access, filter)
  const link = (changes: Partial<Filter>) => `/${toQuery({ ...filter, ...changes })}`
  const selectedIds = selected.map(({ id }) => id)
  const inSpectrum = bands.filter(band => band.hit).length

  return (
    <SelectionProvider ids={selectedIds}>
      <FilterForm>
        <input type="hidden" name="auswahl" value={selectedIds.join(',')} />
        <div className="mb-6 grid items-end gap-x-12 gap-y-5 lg:grid-cols-[1fr_minmax(0,26rem)]">
          <div>
            <h1 className="text-3xl">Bauteile nach Wellenlänge finden</h1>
            <p className="mt-2 max-w-[60ch] text-lg text-ink-soft">Jeder Balken ist ein Bauteil und zeigt, in welchem Licht es arbeitet.</p>
          </div>
          <div className="relative">
            <label htmlFor="q" className="sr-only">
              Suche nach Name, Nummer oder Hersteller
            </label>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-ink-soft" />
            <Input id="q" name="q" type="search" defaultValue={filter.q} placeholder="Name, Nummer oder Hersteller" autoComplete="off" className="h-12 pl-11" />
          </div>
        </div>

        <SpectrumExplorer
          bands={bands}
          from={filter['wl-von']}
          to={filter['wl-bis']}
          selection={selectedIds}
          summary={isFiltered(filter) ? `${inSpectrum} von ${bands.length} Balken passen zur Auswahl` : `${bands.length} von ${visible} Bauteilen haben einen Bezug zu Licht`}
        />

        <div className="mt-8 grid gap-x-12 gap-y-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <FilterPanel active={countPanelFilters(filter)}>
            <Filters filter={filter} manufacturers={manufacturers} showStatus={access.role !== 'gast'} />
          </FilterPanel>

          <section aria-labelledby="treffer">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4">
              <h2 id="treffer" className="text-xl">
                <span role="status">{hits === visible ? `${visible} Bauteile` : `${hits} von ${visible} Bauteilen`}</span>
              </h2>
              <div className="flex items-center gap-3">
                <label htmlFor="sortierung" className="text-sm">
                  Sortieren nach
                </label>
                <Select id="sortierung" name="sortierung" defaultValue={filter.sortierung} className="w-48">
                  {Object.entries(SORTS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {rows.length > 0 ? (
              <>
                <div aria-hidden className={cn(ROW_GRID, 'condensed hidden pb-2 text-sm text-ink-soft')}>
                  <span>Bauteil</span>
                  <AxisTicks only={[200, 400, 700, 1000, 2000]} />
                  <span>Kennwerte</span>
                  <span className="text-right">Preis</span>
                  <span className="w-32" />
                </div>
                <ul className="border-b border-line transition-opacity group-data-pending:opacity-55">
                  {rows.map(part => (
                    <PartRow
                      key={part.id}
                      part={part}
                      href={withSelection(`/bauteil/${part.id}`, selectedIds)}
                      isSelected={selectedIds.includes(part.id)}
                      compareHref={link({ auswahl: toggleCompare(selectedIds, part.id) })}
                    />
                  ))}
                </ul>
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center">
                <p className="text-lg font-medium">Dazu gibt es kein Bauteil.</p>
                <p className="mx-auto mt-1 max-w-[48ch] text-ink-soft">Oft hilft ein größerer Wellenlängenbereich oder eine Kategorie weniger.</p>
              </div>
            )}

            {pages > 1 && (
              <nav aria-label="Seiten" className="mt-6 flex items-center justify-center gap-4">
                {page > 1 && (
                  <Button asChild variant="outline">
                    <Link href={link({ seite: page - 1 })}>
                      <ChevronLeft aria-hidden />
                      Zurück
                    </Link>
                  </Button>
                )}
                <span>
                  Seite {page} von {pages}
                </span>
                {page < pages && (
                  <Button asChild variant="outline">
                    <Link href={link({ seite: page + 1 })}>
                      Weiter
                      <ChevronRight aria-hidden />
                    </Link>
                  </Button>
                )}
              </nav>
            )}
          </section>
        </div>
      </FilterForm>

      {selected.length > 0 && (
        <section aria-label="Auswahl für den Vergleich" className="sticky bottom-3 z-20 mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line-strong bg-raised p-3 shadow-xl">
          <ul className="relative flex min-w-0 flex-1 gap-2 overflow-x-auto">
            {selected.map(part => (
              <li key={part.id} className="flex shrink-0 items-center rounded-lg bg-accent-soft pl-3 text-sm">
                {part.name}
                <SelectionLink id={part.id} href={link({ auswahl: toggleCompare(selectedIds, part.id) })} replace className="grid size-9 place-items-center rounded-lg">
                  <X aria-hidden className="size-4" />
                  <span className="sr-only">{part.name} entfernen</span>
                </SelectionLink>
              </li>
            ))}
          </ul>
          <Button asChild className="w-full sm:w-auto">
            <Link href={withSelection('/vergleich', selectedIds)}>{selected.length === 1 ? 'Noch eins wählen oder ansehen' : `${selected.length} Bauteile vergleichen`}</Link>
          </Button>
        </section>
      )}
    </SelectionProvider>
  )
}
