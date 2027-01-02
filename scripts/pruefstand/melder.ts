import type { TestEvent } from 'node:test/reporters'

/** Meldet node:test die Ergebnisse als eine Zeile JSON je Prüfung, zum Einlesen in lauf.ts. */
export default async function* report(source: AsyncIterable<TestEvent>): AsyncGenerator<string> {
  for await (const { type, data } of source) {
    if (type !== 'test:pass' && type !== 'test:fail') continue
    const { name, details } = data
    const error = type === 'test:fail' ? data.details.error : undefined
    yield `${JSON.stringify({ name, ok: !error, ms: details.duration_ms, message: error && String((error.cause as Error | undefined)?.message ?? error.message) })}\n`
  }
}
