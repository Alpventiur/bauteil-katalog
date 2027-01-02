import 'server-only'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { and, count, eq, gt, sql } from 'drizzle-orm'
import { withAccess, type Transaction } from '@/db/access.ts'
import { agentLog } from '@/db/agent-schema.ts'
import { agentDb } from '@/db/client.ts'
import type { Outcome } from '@/lib/proposal.ts'
import type { Access } from '@/lib/roles.ts'
import { visibleText } from '@/lib/visible-text.ts'
import { databaseCode } from '../part-writes.ts'
import { Refusal } from '../refusal.ts'

/** Ein Zugriff über MCP: immer mit Agent, sonst käme er nicht bis hierher. */
export type AgentCaller = Access & { agent: NonNullable<Access['agent']>; userId: string; name: string }

/** Begleitet einen Aufruf. So merkt die Adresse /mcp, wenn er gar nicht bis zum Werkzeug kam oder über der Grenze lag. */
export interface Trace {
  isLogged: boolean
  isThrottled: boolean
}

interface Entry {
  tool: string
  outcome: Outcome
  /** Ein Satz für Menschen. Er steht so im Protokoll. */
  summary: string
  proposalId?: number
}

export interface ToolAnswer extends Omit<Entry, 'tool'> {
  data: Record<string, unknown>
}

export const CALLS_PER_MINUTE = 60
export const TOO_MANY = 'Zu viele Aufrufe. In einer Minute geht es weiter.'

const short = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

const append = (tx: Transaction, { agent, userId, name }: AgentCaller, { tool, outcome, summary, proposalId }: Entry) =>
  tx.insert(agentLog).values({ accessId: agent.id, agentLabel: agent.label, userId, userName: name, tool: short(visibleText(tool), 60) || 'ohne Namen', outcome, summary: short(visibleText(summary), 400), proposalId })

/**
 * Das Protokoll ist zugleich der Zähler. So gilt die Grenze auch über mehrere Server hinweg.
 * Vorher kommt eine Sperre je Person, bis zum Ende der Transaktion: Aufrufe derselben Person laufen nacheinander.
 * Ohne sie zählten viele gleichzeitige Aufrufe alle denselben alten Stand und kämen alle durch. Dasselbe gilt für die Grenze offener Vorschläge.
 * Der erste Aufruf über der Grenze steht noch im Protokoll, die weiteren füllen es nicht mehr.
 */
async function isOverLimit(tx: Transaction, caller: AgentCaller, tool: string): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('agent.log'), hashtext(${caller.userId}))`)
  const [recent] = await tx.select({ value: count() }).from(agentLog).where(and(eq(agentLog.accessId, caller.agent.id), gt(agentLog.createdAt, sql`now() - interval '1 minute'`)))
  const calls = recent?.value ?? 0
  if (calls === CALLS_PER_MINUTE) await append(tx, caller, { tool, outcome: 'abgewiesen', summary: `Mehr als ${CALLS_PER_MINUTE} Aufrufe in einer Minute, der Zugang ist kurz gebremst` })
  return calls >= CALLS_PER_MINUTE
}

/** Für alles, was gar nicht bis zu einem Werkzeug kommt oder dort scheitert. Liefert, ob der Aufruf über der Grenze lag. */
export const writeLog = (caller: AgentCaller, entry: Entry): Promise<boolean> =>
  withAccess(agentDb, caller, async tx => {
    if (await isOverLimit(tx, caller, entry.tool)) return true
    await append(tx, caller, entry)
    return false
  })

const refused = (message: string): CallToolResult => ({ isError: true, content: [{ type: 'text', text: message }] })

/**
 * Jeder Werkzeugaufruf läuft hier durch: eine Transaktion mit dem Zugang des Agenten, darin die Arbeit und der Eintrag ins Protokoll.
 * Kein Vorschlag ohne Eintrag, kein Eintrag für etwas, das nicht geschehen ist. Eine Absage nimmt alles zurück und wird danach eigens vermerkt.
 */
export async function runTool(caller: AgentCaller, trace: Trace, tool: string, work: (tx: Transaction) => Promise<ToolAnswer>): Promise<CallToolResult> {
  try {
    const answer = await withAccess(agentDb, caller, async tx => {
      if (await isOverLimit(tx, caller, tool)) return null
      const result = await work(tx)
      await append(tx, caller, { tool, ...result })
      return result
    })
    trace.isLogged = true
    if (!answer) {
      trace.isThrottled = true
      return refused(TOO_MANY)
    }
    return { content: [{ type: 'text', text: JSON.stringify(answer.data) }], structuredContent: answer.data }
  } catch (error) {
    // Zwischen Anmeldung und Abfrage widerrufen oder herabgestuft: Dann lehnt die Datenbank selbst ab.
    const isDenied = databaseCode(error) === '42501'
    const message = error instanceof Refusal ? error.message : isDenied ? 'Dafür fehlt die Berechtigung, oder der Zugang gilt nicht mehr.' : 'Im Katalog ist etwas schiefgegangen. Bitte später noch einmal versuchen.'
    if (!(error instanceof Refusal) && !isDenied) console.error(error)
    trace.isThrottled = await writeLog(caller, { tool, outcome: error instanceof Refusal || isDenied ? 'abgewiesen' : 'gestoert', summary: message }).catch(() => false)
    trace.isLogged = true
    return refused(message)
  }
}
