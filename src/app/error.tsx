'use client'

import { ErrorMessage } from '@/components/error-message.tsx'

/** „retry“ holt die Seite neu vom Server. „reset“ würde nur neu zeichnen, was der Browser schon hat, also wieder den Fehler. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return <ErrorMessage retry={retry} />
}
