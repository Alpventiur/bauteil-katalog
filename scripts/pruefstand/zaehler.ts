import { createServer as createHttpServer } from 'node:http'
import { connect, createServer, type AddressInfo, type Server } from 'node:net'

/**
 * Zählt, wie viele Anweisungen die Anwendung an PostgreSQL schickt. Er sitzt als Durchreiche dazwischen und liest nur mit.
 * Die Zahl ist auf jedem Rechner dieselbe. So fällt eine Abfrage je Zeile auch dann auf, wenn die Datenbank schnell genug ist, sie zu verstecken.
 */
const QUERY = 0x51 // „Q“, eine einfache Anweisung
const EXECUTE = 0x45 // „E“, eine vorbereitete Anweisung mit Werten

/** Jede Nachricht beginnt mit einem Buchstaben und ihrer Länge, nur die allererste hat keinen Buchstaben. Im Netz kommen Nachrichten beliebig zerstückelt an. */
export function createParser(onStatement: () => void): (chunk: Buffer) => void {
  let isStarted = false
  let header = Buffer.alloc(0)
  let skip = 0
  return chunk => {
    for (let at = 0; at < chunk.length;) {
      if (skip > 0) {
        const step = Math.min(skip, chunk.length - at)
        skip -= step
        at += step
        continue
      }
      const size = isStarted ? 5 : 4
      const part = chunk.subarray(at, at + size - header.length)
      header = Buffer.concat([header, part])
      at += part.length
      if (header.length < size) return
      if (isStarted && (header[0] === QUERY || header[0] === EXECUTE)) onStatement()
      skip = header.readInt32BE(size - 4) - 4
      header = Buffer.alloc(0)
      isStarted = true
    }
  }
}

const listen = async (server: Server): Promise<number> => {
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return (server.address() as AddressInfo).port
}

/** „databaseUrl“ bekommt die Anwendung statt der echten Adresse. Unter „counterUrl“ steht der Zählerstand. */
export async function startCounter(target: string): Promise<{ databaseUrl: string; counterUrl: string; stop: () => void }> {
  let count = 0
  const url = new URL(target)
  const database = { host: url.hostname, port: Number(url.port || 5432) }
  const proxy = createServer(incoming => {
    const outgoing = connect(database)
    const parse = createParser(() => count++)
    incoming.on('data', parse)
    incoming.pipe(outgoing).pipe(incoming)
    // Bricht eine Seite ab, endet auch die andere.
    for (const [one, other] of [[incoming, outgoing], [outgoing, incoming]] as const) one.on('error', () => other.destroy())
  })
  const display = createHttpServer((_request, response) => void response.end(String(count)))
  const [port, displayPort] = [await listen(proxy), await listen(display)]
  url.hostname = '127.0.0.1'
  url.port = String(port)
  return {
    databaseUrl: url.toString(),
    counterUrl: `http://127.0.0.1:${displayPort}`,
    stop: () => {
      proxy.close()
      display.close()
      display.closeAllConnections()
    },
  }
}
