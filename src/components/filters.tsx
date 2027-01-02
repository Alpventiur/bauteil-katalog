import Link from 'next/link'
import type { ReactNode } from 'react'
import { Button } from './ui/button.tsx'
import { Field, Input, Select } from './ui/field.tsx'
import { CATEGORIES, CATEGORY_KEYS } from '@/lib/categories.ts'
import { isFiltered, toQuery, type Filter } from '@/lib/filter.ts'
import { STATUS_LABELS, STATUSES } from '@/lib/roles.ts'

function CheckGroup({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">{legend}</legend>
      <div className="grid grid-cols-2 gap-x-4 lg:grid-cols-1">{children}</div>
    </fieldset>
  )
}

function Check({ name, value, checked, children }: { name: string; value: string; checked: boolean; children: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 lg:min-h-8.5">
      <input type="checkbox" name={name} value={value} defaultChecked={checked} className="checkbox size-5 shrink-0" />
      {children}
    </label>
  )
}

/** Kommt vollständig vom Server. Die Werte in den Feldern stammen aus der Adresse. */
export function Filters({ filter, manufacturers, showStatus }: { filter: Filter; manufacturers: readonly { slug: string; name: string }[]; showStatus: boolean }) {
  const [only, ...others] = filter.kategorie
  const category = only && others.length === 0 ? CATEGORIES[only] : null
  const emptied = toQuery({ q: '', kategorie: [], hersteller: [], merkmale: {}, 'wl-von': undefined, 'wl-bis': undefined, 'preis-bis': undefined, status: undefined, seite: 1, sortierung: filter.sortierung, auswahl: filter.auswahl })
  return (
    <>
      <CheckGroup legend="Kategorie">
        {CATEGORY_KEYS.map(key => (
          <Check key={key} name="kategorie" value={key} checked={filter.kategorie.includes(key)}>
            {CATEGORIES[key].label}
          </Check>
        ))}
      </CheckGroup>

      {category && (
        <fieldset className="grid gap-3">
          <legend className="mb-1.5 text-sm font-semibold">Werte für {category.label}</legend>
          {category.attributes.map(({ key, label, unit }) => (
            <div key={key} role="group" aria-label={`${label} in ${unit}`} className="grid grid-cols-2 gap-x-2 gap-y-1">
              <span className="col-span-2 text-sm">
                {label} <span className="text-ink-soft">in {unit}</span>
              </span>
              <Input name={`${key}-von`} defaultValue={filter.merkmale[key]?.von?.toLocaleString('de-DE', { useGrouping: false })} aria-label={`${label} von`} placeholder="von" inputMode="decimal" autoComplete="off" className="h-10" />
              <Input name={`${key}-bis`} defaultValue={filter.merkmale[key]?.bis?.toLocaleString('de-DE', { useGrouping: false })} aria-label={`${label} bis`} placeholder="bis" inputMode="decimal" autoComplete="off" className="h-10" />
            </div>
          ))}
        </fieldset>
      )}

      <CheckGroup legend="Hersteller">
        {manufacturers.map(({ slug, name }) => (
          <Check key={slug} name="hersteller" value={slug} checked={filter.hersteller.includes(slug)}>
            {name}
          </Check>
        ))}
      </CheckGroup>

      <Field id="preis-bis" label="Preis bis, in Euro">
        {attributes => <Input {...attributes} name="preis-bis" defaultValue={filter['preis-bis']} inputMode="decimal" autoComplete="off" />}
      </Field>

      {showStatus && (
        <Field id="status" label="Stand">
          {attributes => (
            <Select {...attributes} name="status" defaultValue={filter.status ?? ''}>
              <option value="">Alle</option>
              {STATUSES.map(status => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}

      <noscript>
        <Button type="submit">Filter anwenden</Button>
      </noscript>
      {isFiltered(filter) && (
        <Button asChild variant="outline">
          <Link href={`/${emptied}`} scroll={false}>
            Filter zurücksetzen
          </Link>
        </Button>
      )}
    </>
  )
}
