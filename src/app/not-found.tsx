import Link from 'next/link'
import { Button } from '@/components/ui/button.tsx'

export default function NotFound() {
  return (
    <div className="py-16">
      <h1 className="text-3xl">Hier ist nichts</h1>
      <p className="mt-3 max-w-[56ch] text-lg text-ink-soft">Die Seite gibt es nicht, oder das Bauteil ist noch nicht freigegeben und gehört zu einer anderen Arbeitsgruppe.</p>
      <Button asChild className="mt-6">
        <Link href="/">Zum Katalog</Link>
      </Button>
    </div>
  )
}
