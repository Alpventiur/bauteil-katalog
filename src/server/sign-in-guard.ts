import 'server-only'

/**
 * Bremse gegen das Durchprobieren von Passwörtern: höchstens 20 Versuche je Konto in einer Minute.
 *
 * Gezählt wird je Konto und nicht je Adresse des Aufrufers. Ohne vorgeschalteten Proxy kennt die Anwendung diese Adresse nicht verlässlich:
 * Der Kopf X-Forwarded-For, aus dem Better Auth sie liest, kommt vom Aufrufer selbst. Wer ihn bei jedem Versuch ändert, finge immer wieder bei null an.
 * Der Preis dafür: Wer eine E-Mail kennt, kann dieses eine Konto mit falschen Versuchen für eine Minute aussperren.
 * Der Zähler liegt im Arbeitsspeicher. Bei mehreren Servern bräuchte es einen gemeinsamen.
 */
const WINDOW_MS = 60_000
const MAX_ATTEMPTS = 20
const MAX_ACCOUNTS = 10_000

const counters = new Map<string, { count: number; until: number }>()

/** Dieselbe Schreibweise, mit der Better Auth das Konto sucht. Gekürzt, damit ein Eintrag nicht beliebig groß wird. */
const keyOf = (email: string): string => email.toLowerCase().slice(0, 254)

/**
 * Zählt einen Versuch, bevor das Passwort geprüft wird. So zählen auch viele gleichzeitige Anfragen einzeln.
 * Ob es das Konto gibt, spielt keine Rolle, sonst verriete die Bremse, welche Adressen ein Konto haben. Liefert false, wenn gerade gebremst wird.
 */
export function countAttempt(email: string, now = Date.now()): boolean {
  const key = keyOf(email)
  const counter = counters.get(key)
  if (counter && counter.until > now) {
    if (counter.count >= MAX_ATTEMPTS) return false
    counter.count++
    return true
  }
  if (counters.size >= MAX_ACCOUNTS) {
    for (const [other, { until }] of counters) if (until <= now) counters.delete(other)
    // So viele verschiedene Adressen in einer Minute probiert niemand in guter Absicht. Lieber ablehnen, als den Speicher zu füllen.
    if (counters.size >= MAX_ACCOUNTS) return false
  }
  counters.set(key, { count: 1, until: now + WINDOW_MS })
  return true
}

/** Nach einer gelungenen Anmeldung beginnt das Konto wieder bei null. */
export function forgetAttempts(email: string): void {
  counters.delete(keyOf(email))
}
