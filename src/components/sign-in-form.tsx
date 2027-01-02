'use client'

import { createAuthClient } from 'better-auth/react'
import { useRef, useState, type FormEvent } from 'react'
import { Button } from './ui/button.tsx'
import { Field, Input } from './ui/field.tsx'
import type { SampleAccount } from '@/lib/sample-accounts.ts'

const client = createAuthClient()

const messageFor = (status: number): string => {
  if (status === 429) return 'Zu viele Versuche. In einer Minute geht es wieder.'
  return status < 500 ? 'E-Mail oder Passwort stimmt nicht.' : 'Die Anmeldung ist gerade nicht erreichbar. Bitte später noch einmal versuchen.'
}

/**
 * Die Anmeldung geht direkt an die Adresse von Better Auth (/api/auth) und nicht über eine Server Action.
 * Dort sitzt die Bremse gegen das Durchprobieren von Passwörtern (src/app/api/auth).
 */
interface Props {
  accounts: readonly SampleAccount[]
  password: string
  target: string
  /** Gibt es die Anmeldung über die Einrichtung? */
  hasOidc: boolean
  /** Meldung, mit der die Einrichtung zurückgeschickt hat */
  initialError: string
}

export function SignInForm({ accounts, password, target, hasOidc, initialError }: Props) {
  const emailField = useRef<HTMLInputElement>(null)
  const passwordField = useRef<HTMLInputElement>(null)
  const [error, setError] = useState(initialError)
  const [isPending, setPending] = useState(false)

  const signIn = async (email: string, secret: string) => {
    setPending(true)
    setError('')
    // Ohne Verbindung wirft der Client, statt einen Fehler zurückzugeben. Dann blieben die Knöpfe gesperrt.
    const { error: failure } = await client.signIn.email({ email, password: secret }).catch(() => ({ error: { status: 503 } }))
    if (failure) {
      setPending(false)
      setError(messageFor(failure.status))
      return
    }
    // Ganz neu laden: Nichts von vorher, etwa eine Seite aus Sicht eines Gastes, bleibt im Speicher des Browsers.
    window.location.assign(target)
  }

  const signInWithOidc = async () => {
    setPending(true)
    setError('')
    // Der Server antwortet mit der Adresse des Anbieters, und der Client leitet dorthin weiter. Anbieter und Fehlerweg legt der Server fest.
    const { error: failure } = await client.signIn.social({ provider: 'einrichtung', callbackURL: target }).catch(() => ({ error: { status: 503 } }))
    if (!failure) return
    setPending(false)
    setError('Die Einrichtung ist gerade nicht erreichbar. Bitte später noch einmal versuchen.')
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void signIn(emailField.current?.value ?? '', passwordField.current?.value ?? '')
  }

  return (
    <div className="mt-8 grid gap-x-14 gap-y-10 md:grid-cols-2">
      <section aria-labelledby="beispielkonten">
        <h2 id="beispielkonten" className="text-xl">
          Beispielkonten
        </h2>
        <ul className="mt-3 border-b border-line">
          {accounts.map(({ email, name, hint }) => (
            <li key={email} className="flex items-center justify-between gap-4 border-t border-line py-3">
              <div>
                <p className="font-medium">{name}</p>
                <p className="text-sm text-ink-soft">{hint}</p>
              </div>
              <Button variant="outline" size="small" disabled={isPending} onClick={() => void signIn(email, password)}>
                Anmelden<span className="sr-only"> als {name}</span>
              </Button>
            </li>
          ))}
        </ul>
        {hasOidc && (
          <div className="mt-8">
            <h2 className="text-xl">Mit dem Konto der Einrichtung</h2>
            <p className="mt-1 text-sm text-ink-soft">Über OpenID Connect. Wer zum ersten Mal kommt, ist Gast, bis ein Admin eine Rolle vergibt.</p>
            <Button variant="outline" className="mt-3" disabled={isPending} onClick={() => void signInWithOidc()}>
              Weiter zur Einrichtung
            </Button>
          </div>
        )}
      </section>

      <form onSubmit={submit} className="grid content-start gap-4" aria-labelledby="mit-passwort">
        <h2 id="mit-passwort" className="text-xl">
          Mit E-Mail und Passwort
        </h2>
        <Field id="email" label="E-Mail">
          {attributes => <Input {...attributes} ref={emailField} type="email" autoComplete="username" required />}
        </Field>
        <Field id="password" label="Passwort" hint={`Für alle Beispielkonten: ${password}`}>
          {attributes => <Input {...attributes} ref={passwordField} type="password" autoComplete="current-password" required />}
        </Field>
        <p role="alert" className="text-sm font-medium text-danger empty:hidden">
          {error}
        </p>
        <Button type="submit" disabled={isPending} className="justify-self-start">
          {isPending ? 'Einen Moment' : 'Anmelden'}
        </Button>
      </form>
    </div>
  )
}
