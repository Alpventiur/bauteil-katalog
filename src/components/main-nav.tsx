'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { parseSelection, withSelection } from '@/lib/selection.ts'

export interface NavItem {
  href: string
  label: string
  count?: number
}

/** Die Auswahl für den Vergleich steht in der Adresse und wandert deshalb zum Katalog und zum Vergleich mit. */
export function MainNav({ items }: { items: readonly NavItem[] }) {
  const path = usePathname()
  const selection = parseSelection(useSearchParams().get('auswahl')?.split(',') ?? [])
  const list = useRef<HTMLUListElement>(null)
  // Am Handy ist die Leiste seitlich rollbar. Der aktuelle Bereich soll zu sehen sein.
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [path])
  return (
    <nav aria-label="Hauptbereiche">
      <ul ref={list} className="flex gap-1">
        {items.map(({ href, label, count }) => {
          const carriesSelection = href === '/' || href === '/vergleich'
          const badge = href === '/vergleich' ? selection.length : count
          return (
            <li key={href}>
              <Link
                href={carriesSelection ? withSelection(href, selection) : href}
                aria-current={path === href ? 'page' : undefined}
                className="flex h-11 items-center gap-2 border-b-2 border-transparent px-2.5 whitespace-nowrap text-ink-soft hover:text-ink aria-[current=page]:border-accent aria-[current=page]:font-medium aria-[current=page]:text-ink md:h-15"
              >
                {label}
                {badge ? (
                  <span className="grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-sm font-medium text-accent-ink">
                    {badge}
                    <span className="sr-only">{href === '/vergleich' ? ' gewählt' : ' offen'}</span>
                  </span>
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
