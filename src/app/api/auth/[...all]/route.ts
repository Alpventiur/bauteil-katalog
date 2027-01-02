import { toNextJsHandler } from 'better-auth/next-js'
import { z } from 'zod'
import { auth } from '@/server/auth.ts'
import { oidc, OIDC_PROVIDER } from '@/server/oidc.ts'
import { countAttempt, forgetAttempts } from '@/server/sign-in-guard.ts'

const handler = toNextJsHandler(auth)
const SIGN_IN = '/api/auth/sign-in/email'
const SIGN_IN_OIDC = '/api/auth/sign-in/social'
const CALLBACK_OIDC = `/api/auth/callback/${OIDC_PROVIDER}`

const notFound = (): Response => Response.json({ message: 'Diese Adresse gibt es nicht.' }, { status: 404 })

/** Nur Ziele auf dieser Seite, dieselbe Regel wie auf der Anmeldeseite */
const oidcInput = z.object({ callbackURL: z.string().max(500).regex(/^\/([a-z0-9][^\\]*)?$/i) })

/** Weiter geht genau das, was hier gelesen und geprüft wurde, damit Better Auth nichts anderes darin lesen kann. */
function forward(request: Request, body: unknown): Promise<Response> {
  const headers = new Headers(request.headers)
  headers.set('content-type', 'application/json')
  headers.delete('content-length')
  return handler.POST(new Request(request.url, { method: 'POST', headers, body: JSON.stringify(body) }))
}

/**
 * Better Auth bringt viele Adressen mit, etwa zum Ändern von Name und Passwort oder zum Auflisten der Sitzungen.
 * Der Katalog braucht davon drei: die Anmeldung mit Passwort sowie Hinweg und Rückweg der Anmeldung über die Einrichtung.
 * Alles andere bleibt zu: Was es nicht gibt, kann niemand missbrauchen.
 * Abgemeldet wird über eine Server Action, die Sitzung liest der Server selbst (src/server/access.ts).
 */
export async function POST(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url)
  if (pathname !== SIGN_IN && !(oidc && pathname === SIGN_IN_OIDC)) return notFound()
  // Nur JSON, so wie es das eigene Formular schickt. Better Auth nähme auch Formulardaten an, und die kämen ungezählt an der Bremse vorbei.
  const isJson = /^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')
  const body: unknown = isJson ? await request.json().catch(() => null) : null

  if (pathname === SIGN_IN_OIDC) {
    const input = oidcInput.safeParse(body)
    if (!input.success) return Response.json({ message: 'Das Ziel nach der Anmeldung passt nicht.' }, { status: 400 })
    // Anbieter und Rückweg bei Fehlern legt der Server fest, nicht der Aufrufer.
    return forward(request, { provider: OIDC_PROVIDER, callbackURL: input.data.callbackURL, errorCallbackURL: '/anmelden' })
  }

  const email = z.object({ email: z.string() }).safeParse(body).data?.email
  if (email === undefined) return Response.json({ message: 'Die Anmeldung erwartet E-Mail und Passwort als JSON.' }, { status: 400 })
  if (!countAttempt(email)) return Response.json({ message: 'Zu viele Versuche. In einer Minute geht es wieder.' }, { status: 429 })
  const response = await forward(request, body)
  if (response.ok) forgetAttempts(email)
  return response
}

/** Der Rückweg vom Anbieter. Better Auth prüft dabei Einmalwert (state), PKCE, Unterschrift, Aussteller, Empfänger und nonce. */
export async function GET(request: Request): Promise<Response> {
  return oidc && new URL(request.url).pathname === CALLBACK_OIDC ? handler.GET(request) : notFound()
}
