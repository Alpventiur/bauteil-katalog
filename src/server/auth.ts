import 'server-only'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import { genericOAuth } from 'better-auth/plugins/generic-oauth'
import { account, session, user, verification } from '@/db/auth-schema.ts'
import { authDb } from '@/db/client.ts'
import { oidc, OIDC_PROVIDER } from './oidc.ts'

const baseURL = process.env.BETTER_AUTH_URL ?? 'http://localhost:3210'

/** Better Auth beantwortet nur die Frage „Wer ist das?“. Was jemand darf, steht in katalog.member. */
export const auth = betterAuth({
  baseURL,
  trustedOrigins: [baseURL, baseURL.replace('localhost', '127.0.0.1')],
  database: drizzleAdapter(authDb, { provider: 'pg', schema: { user, session, account, verification } }),
  emailAndPassword: {
    enabled: true,
    // Konten kommen aus den Beispieldaten. Eine offene Registrierung gibt es nicht.
    disableSignUp: true,
  },
  account: {
    // Dieselbe E-Mail heißt nicht dieselbe Person: Ein Konto der Einrichtung wird nie still an ein vorhandenes Konto gehängt.
    accountLinking: { enabled: false },
    encryptOAuthTokens: true,
  },
  session: { expiresIn: 60 * 60 * 12 },
  // Die eingebaute Bremse zählt je Adresse des Aufrufers und liest sie aus dem Kopf X-Forwarded-For. Ohne Proxy davor setzt der Aufrufer
  // diesen Kopf selbst und könnte sie so umgehen. Gebremst wird deshalb je Konto, in src/server/sign-in-guard.ts.
  rateLimit: { enabled: false },
  advanced: { cookiePrefix: 'katalog' },
  telemetry: { enabled: false },
  plugins: [
    // Die Unterschrift des ID-Tokens wird immer geprüft. Kann der Anbieter keinen Schlüssel dafür nennen, bleibt dieser Weg zu.
    ...(oidc ? [genericOAuth({ config: [{ ...oidc, providerId: OIDC_PROVIDER, scopes: ['openid', 'profile', 'email'], pkce: true, requireIdTokenVerification: true, requireEmailVerification: true }] })] : []),
    nextCookies(),
  ],
})
