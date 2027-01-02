'use client'

import { Check, Plus } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { createContext, use, useOptimistic, useTransition, type ComponentProps, type ReactNode } from 'react'
import { buttonVariants } from './ui/button.tsx'
import { cn } from '@/lib/cn.ts'
import { MAX_COMPARE, toggleCompare } from '@/lib/selection.ts'

interface SelectionState {
  ids: readonly number[]
  toggle: (id: number, replace: boolean) => void
}

const Selection = createContext<SelectionState>({ ids: [], toggle: () => undefined })

/**
 * Die Auswahl für den Vergleich steht in der Adresse, und eine neue Adresse braucht einen Weg zum Server und zurück.
 * Wer schneller klickt, rechnete bis dahin mit der alten Auswahl und verlor den ersten Klick.
 * Deshalb gilt hier sofort, was gewünscht ist. Ist die Seite da, gilt wieder die Adresse.
 */
export function SelectionProvider({ ids: loaded, children }: { ids: readonly number[]; children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const current = useSearchParams()
  const [ids, setIds] = useOptimistic(loaded)
  const [, startTransition] = useTransition()

  const toggle = (id: number, replace: boolean) => {
    const next = toggleCompare(ids, id)
    const query = new URLSearchParams(current)
    if (next.length > 0) query.set('auswahl', next.join(','))
    else query.delete('auswahl')
    const text = query.toString().replaceAll('%2C', ',')
    startTransition(() => {
      setIds(next)
      router[replace ? 'replace' : 'push'](text ? `${pathname}?${text}` : pathname, { scroll: false })
    })
  }

  return <Selection value={{ ids, toggle }}>{children}</Selection>
}

/** Ein gewöhnlicher Link, der ein Bauteil aufnimmt oder herausnimmt. Ohne JavaScript und im neuen Tab führt er zur Adresse in href. */
export function SelectionLink({ id, replace = false, ...link }: Omit<ComponentProps<typeof Link>, 'id' | 'onNavigate'> & { id: number }) {
  const { toggle } = use(Selection)
  return (
    <Link
      {...link}
      replace={replace}
      scroll={false}
      prefetch={false}
      onNavigate={event => {
        event.preventDefault()
        toggle(id, replace)
      }}
    />
  )
}

/** Der Knopf in der Trefferliste */
export function CompareButton({ id, name, href }: { id: number; name: string; href: string }) {
  const { ids } = use(Selection)
  const isSelected = ids.includes(id)
  if (!isSelected && ids.length >= MAX_COMPARE) return <span className="grid h-9 w-32 place-items-center text-sm text-ink-soft">{MAX_COMPARE} gewählt</span>
  return (
    <SelectionLink
      id={id}
      href={href}
      replace
      aria-label={isSelected ? `Gewählt: ${name}, aus dem Vergleich nehmen` : `Vergleichen: ${name}`}
      className={cn(buttonVariants({ variant: isSelected ? 'primary' : 'outline', size: 'small' }), 'w-32')}
    >
      {isSelected ? <Check aria-hidden /> : <Plus aria-hidden />}
      {isSelected ? 'Gewählt' : 'Vergleichen'}
    </SelectionLink>
  )
}
