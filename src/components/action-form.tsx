'use client'

import { startTransition, useActionState, type ReactNode } from 'react'
import { announce } from './announcer.tsx'
import { Button } from './ui/button.tsx'
import { cn } from '@/lib/cn.ts'
import type { ActionState } from '@/server/actions.ts'

type Action = (previous: ActionState, formData: FormData) => Promise<ActionState>

interface Props {
  action: Action
  /** Unsichtbare Angaben, zum Beispiel Nummer und Version des Bauteils */
  hidden?: Record<string, string | number>
  label: ReactNode
  variant?: 'primary' | 'outline' | 'danger'
  size?: 'default' | 'small'
  className?: string
  children?: ReactNode
}

/** Ein Formular mit einem Knopf für eine Server Action. Zeigt danach, ob es geklappt hat. Angesagt wird das über den Announcer. */
export function ActionForm({ action, hidden = {}, label, variant, size, className, children }: Props) {
  const [state, submit, isPending] = useActionState(
    async (previous: ActionState, formData: FormData) => {
      // Erst leeren, damit eine gleichlautende Meldung danach wieder als neu auffällt
      announce('')
      const next = await action(previous, formData)
      announce(next.message)
      return next
    },
    { ok: true, message: '' },
  )
  return (
    <form
      action={submit}
      // React leert ein Formular nach jeder Server Action, auch nach einem Fehler. Selbst abgeschickt bleibt stehen, was gewählt war.
      onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        startTransition(() => submit(data))
      }}
      className={cn('grid gap-3', className)}
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <Button type="submit" variant={variant} size={size} disabled={isPending}>
        {label}
      </Button>
      <p className={cn('text-sm font-medium empty:hidden', state.ok ? 'text-released' : 'text-danger')}>{!isPending && state.message}</p>
    </form>
  )
}
