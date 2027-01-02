'use client'

import Link from 'next/link'
import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { Button } from './ui/button.tsx'
import { Field, Input, Select, Textarea } from './ui/field.tsx'
import { CATEGORIES, CATEGORY_KEYS, isCategory } from '@/lib/categories.ts'
import type { FormValues } from '@/lib/part-input.ts'
import { savePart } from '@/server/actions.ts'

interface Props {
  /** Leer beim Anlegen, sonst die gespeicherten Werte samt id und version */
  initial: FormValues
  manufacturers: readonly { id: number; name: string }[]
  /** Nur Admins wählen die Arbeitsgruppe. Bei Bearbeitern steht sie fest, und die Datenbank besteht darauf. */
  workgroups: readonly { id: number; name: string }[] | null
  cancelHref: string
}

export function PartForm({ initial, manufacturers, workgroups, cancelHref }: Props) {
  const [state, submit, isPending] = useActionState(savePart, { errors: {}, message: '' })
  const [category, setCategory] = useState(initial.category ?? '')
  const summary = useRef<HTMLParagraphElement>(null)

  // Nach einem Fehler springt der Fokus zur Meldung, damit sie auch ohne Blick auf den Bildschirm ankommt.
  useEffect(() => {
    if (state.message) summary.current?.focus()
  }, [state])

  const input = (name: string, label: string, options: { hint?: string; decimal?: boolean; optional?: boolean; className?: string } = {}) => (
    <Field id={name} label={label} hint={options.hint} error={state.errors[name]} className={options.className}>
      {attributes => <Input {...attributes} name={name} defaultValue={initial[name]} inputMode={options.decimal ? 'decimal' : undefined} required={!options.optional} autoComplete="off" />}
    </Field>
  )

  return (
    <form
      action={submit}
      // Die Meldungen kommen vom Server. „required“ an den Feldern sagt Vorleseprogrammen, was nötig ist.
      noValidate
      // Selbst abgeschickt, damit React die Felder nach einem Fehler nicht leert
      onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        startTransition(() => submit(data))
      }}
      className="mt-8 grid max-w-[52rem] gap-9"
    >
      <p ref={summary} tabIndex={-1} role="alert" className="rounded-xl bg-danger-soft px-4 py-3 font-medium text-danger empty:hidden">
        {state.message}
      </p>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {initial.version && <input type="hidden" name="version" value={initial.version} />}

      <fieldset className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <legend className="mb-4 text-lg font-semibold">Grundangaben</legend>
        {input('name', 'Name', { className: 'sm:col-span-2' })}
        {input('articleNumber', 'Nummer', { hint: 'Zum Beispiel LI-PK-050-VIS' })}
        <Field id="manufacturerId" label="Hersteller" error={state.errors.manufacturerId}>
          {attributes => (
            <Select {...attributes} name="manufacturerId" required defaultValue={initial.manufacturerId ?? ''}>
              <option value="" disabled>
                Bitte wählen
              </option>
              {manufacturers.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {workgroups && (
          <Field id="workgroupId" label="Arbeitsgruppe">
            {attributes => (
              <Select {...attributes} name="workgroupId" defaultValue={workgroups[0]?.id}>
                {workgroups.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {input('price', 'Preis in Euro', { decimal: true })}
        <Field id="description" label="Beschreibung" error={state.errors.description} className="sm:col-span-2">
          {attributes => <Textarea {...attributes} name="description" maxLength={600} defaultValue={initial.description} />}
        </Field>
      </fieldset>

      <fieldset className="grid gap-x-6 gap-y-5 sm:grid-cols-3">
        <legend className="mb-4 text-lg font-semibold">Technische Werte</legend>
        <Field id="category" label="Kategorie" error={state.errors.category} className="sm:col-span-3 sm:max-w-64">
          {attributes => (
            <Select {...attributes} name="category" required value={category} onChange={event => setCategory(event.target.value)}>
              <option value="" disabled>
                Bitte wählen
              </option>
              {CATEGORY_KEYS.map(key => (
                <option key={key} value={key}>
                  {CATEGORIES[key].singular}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {isCategory(category) && CATEGORIES[category].attributes.map(({ key, label, unit }) => <div key={`${category}-${key}`}>{input(`specs.${key}`, `${label} in ${unit}`, { decimal: true })}</div>)}
      </fieldset>

      <fieldset className="grid items-start gap-x-6 gap-y-5 sm:grid-cols-4">
        <legend className="mb-4 text-lg font-semibold">Einsatzbereich</legend>
        {input('wavelengthMin', 'Wellenlänge von (nm)', { decimal: true, optional: true })}
        {input('wavelengthMax', 'Wellenlänge bis (nm)', { decimal: true, optional: true })}
        {input('temperatureMin', 'Temperatur von (°C)', { decimal: true })}
        {input('temperatureMax', 'Temperatur bis (°C)', { decimal: true })}
        <p className="text-sm text-ink-soft sm:col-span-4">Die Wellenlänge bleibt bei Bauteilen ohne Bezug zu Licht leer.</p>
      </fieldset>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Wird gespeichert' : 'Als Entwurf speichern'}
        </Button>
        <Button asChild variant="outline">
          <Link href={cancelHref}>Abbrechen</Link>
        </Button>
      </div>
    </form>
  )
}
