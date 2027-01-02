'use client'

import { Bot, ChevronDown, CircleUserRound, LogOut } from 'lucide-react'
import Link from 'next/link'
import { DropdownMenu } from 'radix-ui'
import { useTransition } from 'react'
import { Button } from './ui/button.tsx'
import { signOut } from '@/server/actions.ts'

const item = 'flex h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 outline-none data-highlighted:bg-accent-soft'

export function AccountMenu({ name, role, hasAgents }: { name: string; role: string; hasAgents: boolean }) {
  const [isPending, startTransition] = useTransition()
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button variant="quiet" className="h-11 px-2.5">
          <CircleUserRound aria-hidden className="sm:hidden" />
          <span className="sr-only sm:not-sr-only sm:grid sm:text-left sm:leading-tight">
            <span className="text-sm">{name}</span>
            <span className="sr-only">, </span>
            <span className="text-sm font-normal text-ink-soft">{role}</span>
          </span>
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-40 min-w-48 rounded-xl border border-line bg-raised p-1.5 text-ink shadow-lg">
          <DropdownMenu.Label className="px-3 py-2 text-sm text-ink-soft sm:hidden">
            {name}, {role}
          </DropdownMenu.Label>
          {hasAgents && (
            <DropdownMenu.Item asChild className={item}>
              <Link href="/agenten">
                <Bot aria-hidden className="size-4" />
                Agenten
              </Link>
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item disabled={isPending} onSelect={() => startTransition(() => signOut())} className={item}>
            <LogOut aria-hidden className="size-4" />
            Abmelden
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
