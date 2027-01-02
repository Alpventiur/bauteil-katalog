'use client'

import { ErrorMessage } from '@/components/error-message.tsx'
import './globals.css'

/**
 * Für Fehler im Rahmen selbst: Die Kopfzeile liest die Anmeldung aus der Datenbank, und error.tsx fängt nur, was darunter liegt.
 * Diese Seite ersetzt dann das ganze Dokument und bringt deshalb html, body und die Gestaltung selbst mit.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="de">
      <body className="font-sans antialiased">
        <title>Das hat nicht geklappt | Bauteil-Katalog</title>
        <main className="mx-auto w-full max-w-[86rem] px-4 sm:px-6 lg:px-8">
          <ErrorMessage retry={retry} />
        </main>
      </body>
    </html>
  )
}
