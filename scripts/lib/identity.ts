import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import Provider, { interactionPolicy, type Configuration } from 'oidc-provider'

/**
 * Testanbieter für die Anmeldung über OpenID Connect, nur zum Ausprobieren und für die Prüfungen.
 * Dahinter steckt oidc-provider, eine zertifizierte Umsetzung des Standards. Sie prüft unsere Seite so streng wie ein echter Anbieter:
 * Rücksprungadresse, PKCE und Client-Schlüssel müssen stimmen. Statt eines Passworts wählt man hier nur eine Person aus.
 */
const PEOPLE = [
  { id: 'person-mara', name: 'Mara Vogt', email: 'mara.vogt@einrichtung.example', hint: 'neu im Katalog' },
  // Dieselbe E-Mail wie ein Beispielkonto. Der Katalog darf die beiden nicht einfach für dieselbe Person halten.
  { id: 'person-ines', name: 'Ines Brandt', email: 'optik@katalog.example', hint: 'E-Mail gehört schon zu einem Konto mit Passwort' },
] as const

const page = (uid: string): string => `<!doctype html>
<html lang="de">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Testanbieter</title>
<style>
  body { font: 1.05rem/1.5 system-ui, sans-serif; max-width: 30rem; margin: 12vh auto; padding: 0 1.25rem; color: #16222a; background: #fff }
  button { display: block; width: 100%; margin: .6rem 0; padding: .8rem 1rem; font: inherit; text-align: left; color: inherit; background: #fff; border: 1px solid #6b7c86; border-radius: .6rem; cursor: pointer }
  button:hover { border-color: #16222a }
  small { display: block; color: #4c5c66 }
</style>
<h1>Testanbieter</h1>
<p>Steht für die Anmeldung einer Einrichtung. Bitte eine Person wählen.</p>
<form method="post" action="/konto/${encodeURIComponent(uid)}">
  ${PEOPLE.map(({ id, name, hint }) => `<button name="person" value="${id}">${name}<small>${hint}</small></button>`).join('\n  ')}
  <button name="person" value="">Abbrechen</button>
</form>
</html>`

export interface IdentityProvider {
  /** Was die Anwendung braucht, um diesen Anbieter zu benutzen */
  env: Record<string, string>
  stop: () => void
}

export async function startIdentityProvider(port: number, appUrl: string): Promise<IdentityProvider> {
  const issuer = `http://localhost:${port}`
  const client = { client_id: 'bauteil-katalog', client_secret: randomBytes(24).toString('hex') }
  const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ format: 'jwk' })
  const scope = 'openid profile email'

  // Jedes Mal wieder fragen, damit sich beim Ausprobieren die Person wechseln lässt
  const { Check, base } = interactionPolicy
  const policy = base()
  policy.get('login')?.checks.add(new Check('ask_every_time', 'Bei jeder Anmeldung eine Person wählen', ({ oidc }) => !oidc.result?.login))

  const configuration: Configuration = {
    clients: [{ ...client, redirect_uris: [`${appUrl}/api/auth/callback/einrichtung`], grant_types: ['authorization_code'], response_types: ['code'] }],
    claims: { openid: ['sub'], profile: ['name'], email: ['email', 'email_verified'] },
    cookies: { keys: [randomBytes(24).toString('hex')] },
    jwks: { keys: [{ ...key, kid: 'test', use: 'sig', alg: 'RS256' } as never] },
    pkce: { required: () => true },
    features: { devInteractions: { enabled: false } },
    interactions: { policy, url: (_context, { uid }) => `/konto/${uid}` },
    ttl: { Session: 600, Interaction: 600, Grant: 600, AccessToken: 600, IdToken: 600 },
    findAccount: (_context, id) => {
      const person = PEOPLE.find(({ id: known }) => known === id)
      return person && { accountId: id, claims: () => ({ sub: id, name: person.name, email: person.email, email_verified: true }) }
    },
    // Der Katalog gehört zur Einrichtung, deshalb entfällt die Frage „Darf diese Anwendung Ihre Daten sehen?“
    loadExistingGrant: async ({ oidc }) => {
      const grant = new oidc.provider.Grant({ clientId: oidc.client?.clientId, accountId: oidc.session?.accountId })
      grant.addOIDCScope(scope)
      await grant.save()
      return grant
    },
  }
  const provider = new Provider(issuer, configuration)
  const handle = provider.callback()

  const server = createServer((request, response) => {
    const uid = /^\/konto\/([\w-]+)$/.exec(request.url ?? '')?.[1]
    if (!uid) return void handle(request, response)
    if (request.method !== 'POST') return void response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(uid))
    let body = ''
    request.on('data', chunk => (body += chunk))
    request.on('end', () => {
      const person = new URLSearchParams(body).get('person')
      const result = person ? { login: { accountId: person, remember: false } } : { error: 'access_denied', error_description: 'Abgebrochen' }
      provider.interactionFinished(request, response, result).catch(() => response.writeHead(400).end('Diese Anmeldung ist abgelaufen.'))
    })
  })
  await new Promise<void>(done => server.listen(port, '127.0.0.1', done))
  return {
    env: { OIDC_DISCOVERY_URL: `${issuer}/.well-known/openid-configuration`, OIDC_CLIENT_ID: client.client_id, OIDC_CLIENT_SECRET: client.client_secret },
    stop: () => {
      server.close()
      server.closeAllConnections()
    },
  }
}
