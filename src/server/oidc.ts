import 'server-only'

/**
 * Anmeldung mit dem Konto der eigenen Einrichtung über OpenID Connect, zum Beispiel Keycloak oder Entra ID.
 * Ohne die drei Angaben gibt es diesen Weg nicht: kein Knopf und keine offene Adresse.
 * Auf dem eigenen Rechner und in den Prüfungen steht dahinter der Testanbieter aus scripts/lib/identity.ts.
 */
export const OIDC_PROVIDER = 'einrichtung'

const { OIDC_DISCOVERY_URL: discoveryUrl, OIDC_CLIENT_ID: clientId, OIDC_CLIENT_SECRET: clientSecret } = process.env

export const oidc = discoveryUrl && clientId && clientSecret ? { discoveryUrl, clientId, clientSecret } : null
