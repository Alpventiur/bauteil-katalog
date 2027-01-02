'use client'

import { Check, Copy } from 'lucide-react'
import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { announce } from './announcer.tsx'
import { Button } from './ui/button.tsx'
import { Field, Input, Select } from './ui/field.tsx'
import { createAgent, type KeyState } from '@/server/actions.ts'

/** Legt einen Zugang an und zeigt den Schlüssel genau einmal. Er bleibt nur im Speicher dieser Seite und verschwindet beim Neuladen. */
export function AgentForm({ lifetimes, address }: { lifetimes: readonly number[]; address: string }) {
  const [state, submit, isPending] = useActionState(
    async (previous: KeyState, formData: FormData) => {
      announce('')
      const next = await createAgent(previous, formData)
      // Der Schlüssel selbst wird nicht vorgelesen.
      announce(next.message)
      return next
    },
    { ok: true, message: '' },
  )
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (state.key) panel.current?.focus()
  }, [state.key])

  return (
    <>
      <form
        onSubmit={event => {
          event.preventDefault()
          const form = event.currentTarget
          startTransition(() => submit(new FormData(form)))
        }}
        className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
      >
        <Field id="label" label="Name des Agenten">
          {attributes => <Input {...attributes} name="label" maxLength={40} required autoComplete="off" placeholder="Zum Beispiel Preisabgleich" />}
        </Field>
        <Field id="days" label="Gültig für">
          {attributes => (
            <Select {...attributes} name="days" defaultValue={30}>
              {lifetimes.map(days => (
                <option key={days} value={days}>
                  {days} Tage
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" disabled={isPending}>
          Zugang anlegen
        </Button>
      </form>
      {!state.ok && <p className="mt-3 text-sm font-medium text-danger">{state.message}</p>}
      {state.key && (
        <div ref={panel} tabIndex={-1} role="group" aria-label="Neuer Zugang" className="mt-5 grid gap-4 rounded-2xl bg-accent-soft p-5">
          <div>
            <p className="font-medium">{state.message} Diesen Schlüssel jetzt kopieren, er wird nicht noch einmal angezeigt.</p>
            <p className="mt-1 text-sm text-ink-soft">Gespeichert ist nur ein Hashwert davon. Geht der Schlüssel verloren, legen Sie einfach einen neuen Zugang an.</p>
          </div>
          <Copyable label="Schlüssel" text={state.key} />
          <Copyable label="Adresse für das MCP-Programm" text={address} />
        </div>
      )}
    </>
  )
}

function Copyable({ label, text }: { label: string; text: string }) {
  const [isCopied, setCopied] = useState(false)
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-3 gap-y-1.5">
      <p className="col-span-2 text-sm font-medium">{label}</p>
      <code data-testid={label} className="flex min-h-11 items-center rounded-lg bg-raised px-3 py-2 text-sm break-all select-all">
        {text}
      </code>
      <Button
        variant="outline"
        size="icon"
        aria-label={`${label} kopieren`}
        onClick={async () => {
          await navigator.clipboard.writeText(text)
          setCopied(true)
          announce(`${label} kopiert.`)
        }}
      >
        {isCopied ? <Check aria-hidden /> : <Copy aria-hidden />}
      </Button>
    </div>
  )
}
