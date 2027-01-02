import { Client, StreamableHTTPClientTransport, type Tool } from '@modelcontextprotocol/client'

/**
 * Die Verbindung des Agenten zum Katalog. Mehr als diese Werkzeuge hat er nicht: keine Dateien, keine Datenbank, kein Netz sonst.
 */
export interface Catalog {
  tools: Tool[]
  instructions: string
  /** Ruft ein Werkzeug auf. Eine Absage des Katalogs ist ein normales Ergebnis und kein Absturz. */
  call: <T = Record<string, unknown>>(name: string, args: Record<string, unknown>) => Promise<{ ok: true; data: T } | { ok: false; message: string }>
  close: () => Promise<void>
}

export async function connect(address: string, key: string): Promise<Catalog> {
  const client = new Client({ name: 'katalog-agent', version: '0.1.0' }, { versionNegotiation: { mode: 'auto' } })
  await client.connect(new StreamableHTTPClientTransport(new URL(address), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }))
  const { tools } = await client.listTools()
  return {
    tools,
    instructions: client.getInstructions() ?? '',
    call: async <T>(name: string, args: Record<string, unknown>) => {
      try {
        const { isError, structuredContent, content } = await client.callTool({ name, arguments: args })
        if (!isError) return { ok: true as const, data: structuredContent as T }
        return { ok: false as const, message: content.map(block => (block.type === 'text' ? block.text : '')).join('\n') }
      } catch (error) {
        return { ok: false as const, message: error instanceof Error ? error.message : String(error) }
      }
    },
    close: () => client.close(),
  }
}

/** Was search_parts und compare_parts je Bauteil liefern, soweit der Agent es braucht */
export interface CatalogPart {
  id: number
  articleNumber: string
  name: string
  description: string
  category: string
  status: string
  priceEuro: number
  wavelengthMin: number | null
  wavelengthMax: number | null
}
export interface SearchResult {
  total: number
  parts: CatalogPart[]
}
export interface Proposed {
  proposalId: number
  isNew: boolean
}
