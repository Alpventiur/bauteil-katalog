import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { cookies } from 'next/headers'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Announcer } from '@/components/announcer.tsx'
import { SiteHeader } from '@/components/site-header.tsx'
import './globals.css'

// Die Schrift liegt im Projekt (npm-Paket, Lizenz OFL) und wird vom eigenen Server geladen.
const mona = localFont({
  src: '../../node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2',
  weight: '200 900',
  declarations: [{ prop: 'font-stretch', value: '75% 125%' }],
  variable: '--font-mona',
})

export const metadata: Metadata = {
  title: { default: 'Bauteil-Katalog', template: '%s | Bauteil-Katalog' },
  description: 'Optische und elektronische Bauteile suchen, filtern und vergleichen.',
  robots: { index: false },
}

export const viewport: Viewport = { colorScheme: 'light dark' }

export default async function RootLayout({ children }: { children: ReactNode }) {
  const chosen = (await cookies()).get('farben')?.value
  return (
    <html lang="de" className={mona.variable} data-theme={chosen === 'hell' || chosen === 'dunkel' ? chosen : undefined}>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <a href="#inhalt" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-3 focus:text-accent-ink">
          Zum Inhalt
        </a>
        <SiteHeader />
        <main id="inhalt" tabIndex={-1} className="mx-auto w-full max-w-[86rem] flex-1 px-4 pt-6 pb-16 outline-none sm:px-6 lg:px-8 lg:pt-9">
          {children}
        </main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-[86rem] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-6 text-sm text-ink-soft sm:px-6 lg:px-8">
            <p>Von Alpventiur. Gezeigt werden mitgelieferte Beispieldaten.</p>
            <ul className="flex flex-wrap gap-x-6 gap-y-2">
              <li>
                <Link href="/einblick" className="underline underline-offset-4 hover:text-ink">
                  Blick in die Datenbank
                </Link>
              </li>
              <li>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- liefert JSON, keine Seite */}
                <a href="/api/v1/bauteile?q=850" className="underline underline-offset-4 hover:text-ink">
                  Schnittstelle (JSON)
                </a>
              </li>
            </ul>
          </div>
        </footer>
        <Announcer />
      </body>
    </html>
  )
}
