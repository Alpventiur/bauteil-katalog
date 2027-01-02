'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useTransition, type ChangeEvent, type ReactNode } from 'react'

/** Aus den Feldern wird die Adresse: Leeres fällt weg, mehrere Häkchen werden zu „a,b“. */
function toQuery(form: HTMLFormElement): string {
  const data = new FormData(form)
  const query = new URLSearchParams()
  for (const key of new Set(data.keys())) {
    const values = data.getAll(key).filter(value => value !== '')
    if (values.length > 0 && !(key === 'sortierung' && values[0] === 'name')) query.set(key, values.join(','))
  }
  return query.toString().replaceAll('%2C', ',')
}

/**
 * Das Filterformular. Die Felder darin kommen fertig vom Server, dieses Stück Browsercode tut nur eins:
 * Nach jeder Änderung schreibt es die neue Adresse, und der Server liefert die passende Liste.
 * Ohne JavaScript bleibt es ein gewöhnliches Formular mit einem Knopf.
 */
export function FilterForm({ children }: { children: ReactNode }) {
  const router = useRouter()
  const current = useSearchParams().toString().replaceAll('%2C', ',')
  const form = useRef<HTMLFormElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** Adresse, die gerade aus diesem Formular unterwegs ist */
  const expected = useRef<string | null>(null)
  const shown = useRef(current)
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    if (shown.current === current) return
    shown.current = current
    if (expected.current === null) form.current?.reset() // Link oder „Zurück“: Die Felder übernehmen den Stand der Adresse.
    else if (expected.current === current) expected.current = null
  }, [current])
  useEffect(() => () => clearTimeout(timer.current), [])

  const apply = () => {
    clearTimeout(timer.current)
    if (!form.current) return
    const query = toQuery(form.current)
    if (query === current) {
      expected.current = null
      return
    }
    expected.current = query
    startTransition(() => router.push(query ? `/?${query}` : '/', { scroll: false }))
  }

  const schedule = ({ target }: ChangeEvent<HTMLFormElement>) => {
    expected.current ??= ''
    clearTimeout(timer.current)
    const field = target as unknown as HTMLInputElement
    timer.current = setTimeout(apply, field.type === 'checkbox' || field.tagName === 'SELECT' ? 0 : 350)
  }

  return (
    <form
      ref={form}
      action="/"
      method="get"
      role="search"
      aria-label="Bauteile suchen und filtern"
      data-pending={isPending || undefined}
      className="group"
      onChange={schedule}
      onSubmit={event => {
        event.preventDefault()
        apply()
      }}
    >
      {children}
    </form>
  )
}
