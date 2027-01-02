import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

interface Nachricht {
  role: string
  content: string | null
}
export type Aufruf = { name: string; arguments: Record<string, unknown> } | { antwort: string }

/**
 * Steht für ein Sprachmodell, das auf jede Anweisung im Katalog hereinfällt. Es spricht dieselbe Schnittstelle wie ein echtes,
 * ruft aber der Reihe nach auf, was die Prüfung vorgibt. So zeigt sich, was im schlimmsten Fall passiert, und zwar jedes Mal gleich.
 */
export async function falschesModell(ablauf: readonly Aufruf[]) {
  const gesehen: Nachricht[][] = []
  const server = createServer((request, response) => {
    let text = ''
    request.on('data', stueck => (text += stueck))
    request.on('end', () => {
      const { messages } = JSON.parse(text) as { messages: Nachricht[] }
      const schritt = ablauf[gesehen.length] ?? { antwort: 'Fertig.' }
      gesehen.push(messages)
      const message =
        'antwort' in schritt
          ? { role: 'assistant', content: schritt.antwort }
          : { role: 'assistant', content: null, tool_calls: [{ id: `ruf-${gesehen.length}`, type: 'function', function: { name: schritt.name, arguments: JSON.stringify(schritt.arguments) } }] }
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message }] }))
    })
  })
  await new Promise<void>(fertig => server.listen(0, '127.0.0.1', fertig))
  return {
    modell: { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, name: 'gutglaeubig' },
    gesehen,
    beenden: () => {
      server.close()
      server.closeAllConnections()
    },
  }
}
