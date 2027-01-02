'use client'

import { SlidersHorizontal } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from './ui/button.tsx'
import { cn } from '@/lib/cn.ts'

/** Am Rechner steht der Filter immer offen neben der Liste, am Handy klappt ihn ein Knopf auf. */
export function FilterPanel({ active, children }: { active: number; children: ReactNode }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <div>
      <Button type="button" variant="outline" className="w-full lg:hidden" aria-expanded={isOpen} aria-controls="filter" onClick={() => setOpen(!isOpen)}>
        <SlidersHorizontal aria-hidden />
        {isOpen ? 'Filter schließen' : active > 0 ? `Filter (${active} aktiv)` : 'Filter'}
      </Button>
      <div id="filter" className={cn('mt-4 gap-7 lg:mt-0 lg:grid', isOpen ? 'grid' : 'hidden')}>
        {children}
      </div>
    </div>
  )
}
