import { hostHeaderValidationResponse, OAuthError, OAuthErrorCode, originValidationResponse, readRequestBody, requireBearerAuth, type AuthInfo } from '@modelcontextprotocol/server'
import { findAgent } from '@/server/agent-access.ts'
import { TOO_MANY, writeLog, type AgentCaller, type Trace } from '@/server/mcp/call.ts'
import { mcpHandler, type CallContext } from '@/server/mcp/server.ts'
import { isToolName } from '@/server/mcp/tools.ts'

/**
 * Der MCP-Anschluss (Streamable HTTP). Jede Anfrage bringt ihren Zugang mit, eine Sitzung gibt es nicht.
 * Das Cookie der Oberfläche zählt hier nicht, und umgekehrt öffnet ein Agent-Zugang keine Seite der Oberfläche.
 */
const MAX_BODY_BYTES = 64 * 1024

const own = new URL(process.env.BETTER_AUTH_URL ?? 'http://localhost:3210').hostname
const allowedHosts = own === 'localhost' ? ['localhost', '127.0.0.1'] : [own]

const gate = requireBearerAuth({
  verifier: {
    verifyAccessToken: async (token): Promise<AuthInfo> => {
      const found = await findAgent(token)
      if (!found) throw new OAuthError(OAuthErrorCode.InvalidToken, 'Zugang unbekannt, abgelaufen oder widerrufen')
      return { token, clientId: `agent-${found.access.agent?.id}`, scopes: [], expiresAt: found.expiresAt, extra: { access: found.access } }
    },
  },
})

const reject = (status: number, message: string, headers: HeadersInit = {}): Response => Response.json({ jsonrpc: '2.0', error: { code: -32600, message }, id: null }, { status, headers })

/** Der Name des Werkzeugs, wenn die Anfrage eines aufruft */
function calledTool(body: object): string | null {
  const { method, params } = body as { method?: unknown; params?: { name?: unknown } | null }
  return method === 'tools/call' ? String(params?.name ?? '') : null
}

async function serve(request: Request): Promise<Response> {
  // Gegen DNS-Rebinding: Eine fremde Webseite darf den Browser eines Mitarbeiters nicht als Brücke hierher benutzen.
  const foreign = hostHeaderValidationResponse(request, allowedHosts) ?? originValidationResponse(request, allowedHosts)
  if (foreign) return foreign
  const authInfo = await gate(request)
  if (authInfo instanceof Response) return authInfo
  const caller = authInfo.extra?.access as AgentCaller

  const read = await readRequestBody(request, MAX_BODY_BYTES)
  if (read.tooLarge) return reject(413, 'Die Anfrage ist zu groß.')
  let body: unknown
  try {
    body = JSON.parse(read.text)
  } catch {
    return reject(400, 'Die Anfrage ist kein gültiges JSON.')
  }
  // Mehrere Aufrufe in einer Anfrage kennt MCP nicht mehr. So zählt jede Anfrage genau einmal.
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return reject(400, 'Erwartet wird genau eine Nachricht je Anfrage.')

  const tool = calledTool(body)
  const trace: Trace = { isLogged: false, isThrottled: false }
  const context: CallContext = { caller, trace }
  const response = await mcpHandler.fetch(request, { authInfo: { ...authInfo, extra: { context } }, parsedBody: body })
  // Unbekannte Werkzeuge und unpassende Angaben weist schon das SDK ab. Ins Protokoll gehören sie trotzdem.
  // Bei älteren Programmen kommt die Antwort als Strom. Erst am Ende steht fest, ob das Werkzeug lief.
  if (tool === null) return response
  const text = await response.text()
  if (!trace.isLogged) {
    const summary = isToolName(tool) ? 'Die Angaben passen nicht zu diesem Werkzeug' : 'Dieses Werkzeug gibt es nicht'
    // Gerade eben widerrufen? Dann nimmt die Datenbank auch keinen Eintrag mehr an, und die Absage geht trotzdem hinaus.
    trace.isThrottled = await writeLog(caller, { tool, outcome: 'abgewiesen', summary }).catch(error => {
      console.error(error)
      return false
    })
  }
  if (trace.isThrottled) return reject(429, TOO_MANY, { 'Retry-After': '60' })
  return new Response(text, { status: response.status, headers: response.headers })
}

export async function POST(request: Request): Promise<Response> {
  const response = await serve(request)
  // Was zurückkommt, hängt vom Zugang ab und gehört in keinen Zwischenspeicher.
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}
