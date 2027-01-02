import { LogIn } from 'lucide-react'
import Link from 'next/link'
import { Suspense } from 'react'
import { AccountMenu } from './account-menu.tsx'
import { MainNav, type NavItem } from './main-nav.tsx'
import { ThemeToggle } from './theme-toggle.tsx'
import { Button } from './ui/button.tsx'
import { ROLE_LABELS } from '@/lib/roles.ts'
import { getAccess } from '@/server/access.ts'
import { countSubmitted } from '@/server/parts.ts'
import { countOpenProposals } from '@/server/proposals.ts'

export async function SiteHeader() {
  const access = await getAccess()
  const items: NavItem[] = [{ href: '/', label: 'Katalog' }, { href: '/vergleich', label: 'Vergleich' }]
  if (access.role !== 'gast') items.push({ href: '/arbeitsbereich', label: 'Arbeitsbereich' }, { href: '/vorschlaege', label: 'Vorschläge', count: await countOpenProposals(access) })
  if (access.role === 'admin') items.push({ href: '/freigaben', label: 'Freigaben', count: await countSubmitted(access) }, { href: '/rollen', label: 'Rollen' })

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-ground/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-[86rem] flex-wrap items-center gap-x-2 px-4 sm:gap-x-6 sm:px-6 lg:px-8">
        <Link href="/" className="flex h-15 items-center gap-2 font-semibold sm:gap-2.5">
          <svg aria-hidden viewBox="0 0 24 20" className="h-5 w-6 shrink-0">
            <rect x="0" y="1" width="10" height="4.5" rx="1.5" fill="#4f7dff" />
            <rect x="5" y="7.75" width="13" height="4.5" rx="1.5" fill="#1fb262" />
            <rect x="13" y="14.5" width="11" height="4.5" rx="1.5" fill="#ee4a45" />
          </svg>
          <span>Bauteil-Katalog</span>
        </Link>
        {/* Am Handy eine eigene Zeile unter dem Namen */}
        <div className="relative order-last -mx-4 w-[calc(100%+2rem)] overflow-x-auto px-4 md:order-none md:mx-0 md:w-auto md:flex-1 md:px-0">
          <Suspense>
            <MainNav items={items} />
          </Suspense>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          {access.userId ? (
            <AccountMenu name={access.name ?? ''} hasAgents={access.role !== 'gast'} role={access.workgroup ? `${ROLE_LABELS[access.role]}, ${access.workgroup}` : ROLE_LABELS[access.role]} />
          ) : (
            <Button asChild variant="outline" size="small" className="px-2 sm:px-3">
              <Link href="/anmelden">
                <LogIn aria-hidden className="hidden sm:block" />
                Anmelden
              </Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  )
}
