import { OpenAPIHandler } from '@orpc/openapi/fetch'
import { onError, ORPCError } from '@orpc/server'
import { apiRouter } from '@/server/api.ts'

const handler = new OpenAPIHandler(apiRouter, {
  // Absagen wie „nicht gefunden“ oder „Eingabe passt nicht“ sind keine Störung. Ins Protokoll kommt nur, was am Server liegt.
  interceptors: [onError(error => { if (!(error instanceof ORPCError) || error.status >= 500) console.error(error) })],
})

export async function GET(request: Request): Promise<Response> {
  const { response = Response.json({ message: 'Diese Adresse gibt es nicht.' }, { status: 404 }) } = await handler.handle(request, { prefix: '/api/v1' })
  // Was zurückkommt, hängt von der Anmeldung ab. Kein Zwischenspeicher soll die Antwort aufheben und jemand anderem geben.
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}
