import type { Metadata } from 'next'
import { SignInForm } from '@/components/sign-in-form.tsx'
import { SAMPLE_ACCOUNTS, SAMPLE_PASSWORD } from '@/lib/sample-accounts.ts'
import { ROLE_LABELS } from '@/lib/roles.ts'
import { getAccess } from '@/server/access.ts'
import { oidc } from '@/server/oidc.ts'

export const metadata: Metadata = { title: 'Anmelden' }

/** Nur Ziele auf dieser Seite. Sonst könnte ein präparierter Link nach der Anmeldung woandershin führen. */
const safeTarget = (value: string | string[] | undefined): string => (typeof value === 'string' && /^\/[a-z0-9]/i.test(value) ? value : '/')

/** Womit Better Auth zurückschickt, wenn es mit der Einrichtung nicht geklappt hat */
const oidcMessage = (error: string | string[] | undefined): string => {
  if (!error) return ''
  if (error === 'access_denied') return 'Die Anmeldung bei der Einrichtung wurde abgebrochen.'
  if (error === 'account_not_linked') return 'Zu dieser E-Mail gibt es hier schon ein Konto mit Passwort. Bitte damit anmelden.'
  return 'Die Anmeldung über die Einrichtung hat nicht geklappt. Bitte noch einmal versuchen.'
}

export default async function SignInPage({ searchParams }: PageProps<'/anmelden'>) {
  const { weiter, error } = await searchParams
  const access = await getAccess()
  return (
    <div className="mx-auto max-w-[56rem]">
      <h1 className="text-3xl">Anmelden</h1>
      <p className="mt-2 max-w-[60ch] text-lg text-ink-soft">Ohne Anmeldung ist der freigegebene Katalog offen. Mit einem der Beispielkonten kommen Entwürfe, Freigaben und Rollen dazu.</p>
      {access.userId && (
        <p className="mt-5 rounded-xl bg-pending-soft px-4 py-3 text-pending">
          Angemeldet ist gerade {access.name} ({ROLE_LABELS[access.role]}).{weiter ? ' Für diese Seite reichen die Rechte nicht, dafür braucht es ein anderes Konto.' : ''}
        </p>
      )}
      <SignInForm accounts={SAMPLE_ACCOUNTS} password={SAMPLE_PASSWORD} target={safeTarget(weiter)} hasOidc={oidc !== null} initialError={oidcMessage(error)} />
    </div>
  )
}
