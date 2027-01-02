'use client'

import { Plus, Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Input, Label } from './ui/field.tsx'
import { api } from '@/lib/api-client.ts'
import { withSelection } from '@/lib/selection.ts'

type Hit = Awaited<ReturnType<typeof api.parts.search>>[number]

/**
 * Sucht beim Tippen über die Schnittstelle (oRPC). Das ist die eine Stelle, an der der Browser selbst Daten holt:
 * Vorschläge während des Tippens sollen nicht jedes Mal die ganze Seite neu laden.
 */
export function PartSearch({ selection }: { selection: readonly number[] }) {
  const router = useRouter()
  const [text, setText] = useState('')
  const [result, setResult] = useState<{ q: string; hits: Hit[]; failed: boolean } | null>(null)
  const q = text.trim()

  useEffect(() => {
    if (q.length < 2) return
    const abort = new AbortController()
    const timer = setTimeout(() => {
      api.parts.search({ q, limit: 6 }, { signal: abort.signal }).then(
        hits => setResult({ q, hits, failed: false }),
        () => abort.signal.aborted || setResult({ q, hits: [], failed: true }),
      )
    }, 200)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [q])

  const shown = q.length >= 2 ? result : null
  const hits = shown?.hits.filter(({ id }) => !selection.includes(id)) ?? []
  return (
    <div className="relative">
      <Label htmlFor="hinzufuegen" className="mb-1.5">
        Bauteil hinzufügen
      </Label>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-ink-soft" />
        <Input id="hinzufuegen" type="search" value={text} onChange={event => setText(event.target.value)} placeholder="Zum Beispiel Fotodiode" autoComplete="off" className="pl-11" />
      </div>
      <p role="status" className="sr-only">
        {shown && (shown.failed ? 'Suche nicht erreichbar' : `${hits.length} Vorschläge`)}
      </p>
      {shown && (
        <ul aria-label="Vorschläge" className="absolute inset-x-0 z-20 mt-2 rounded-xl border border-line bg-raised p-1.5 shadow-lg">
          {hits.map(hit => (
            <li key={hit.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-left hover:bg-accent-soft"
                onClick={() => {
                  setText('')
                  router.push(withSelection('/vergleich', [...selection, hit.id]), { scroll: false })
                }}
              >
                <span>
                  {hit.name}
                  <span className="condensed block text-sm text-ink-soft">{hit.articleNumber}</span>
                </span>
                <Plus aria-hidden className="size-4 shrink-0" />
              </button>
            </li>
          ))}
          {hits.length === 0 && <li className="px-3 py-2 text-ink-soft">{shown.failed ? 'Die Suche ist gerade nicht erreichbar.' : 'Nichts gefunden.'}</li>}
        </ul>
      )}
    </div>
  )
}
