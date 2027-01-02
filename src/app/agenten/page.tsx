import type { Metadata } from 'next'
import Link from 'next/link'
import { ActionForm } from '@/components/action-form.tsx'
import { AgentForm } from '@/components/agent-form.tsx'
import { Button } from '@/components/ui/button.tsx'
import { ConfirmDialog } from '@/components/ui/dialog.tsx'
import { cn } from '@/lib/cn.ts'
import { formatDate } from '@/lib/format.ts'
import { OUTCOME_LABELS, type Outcome } from '@/lib/proposal.ts'
import { requireRole } from '@/server/access.ts'
import { revokeAgent } from '@/server/actions.ts'
import { LIFETIMES, loadAgents, LOG_SHOWN } from '@/server/agent-access.ts'

export const metadata: Metadata = { title: 'Agenten' }

const TONE: Record<Outcome, string> = { gelesen: 'text-ink-soft', vorgeschlagen: 'text-accent', abgewiesen: 'text-pending', gestoert: 'text-danger' }

export default async function AgentsPage() {
  const access = await requireRole('/agenten', 'bearbeiter', 'admin')
  const { keys, log } = await loadAgents(access)
  const isAdmin = access.role === 'admin'
  const address = `${process.env.BETTER_AUTH_URL ?? 'http://localhost:3210'}/mcp`
  return (
    <>
      <h1 className="text-3xl">Agenten</h1>
      <p className="mt-2 max-w-[68ch] text-lg text-ink-soft">
        Ein Agent ist ein KI-Programm, das den Katalog in Ihrem Namen bedient. Er sieht, was Sie sehen. Ändern kann er nichts, er{' '}
        <Link href="/vorschlaege" className="text-ink underline decoration-line-strong decoration-1 underline-offset-4 hover:decoration-2">
          schlägt es vor
        </Link>
        .
      </p>

      <section aria-labelledby="anlegen" className="mt-9 max-w-3xl">
        <h2 id="anlegen" className="mb-4 text-xl">
          Neuer Zugang
        </h2>
        <AgentForm lifetimes={LIFETIMES} address={address} />
      </section>

      <section aria-labelledby="zugaenge" className="mt-12">
        <h2 id="zugaenge" className="text-xl">
          {isAdmin ? 'Zugänge aller Mitglieder' : 'Ihre Zugänge'}
        </h2>
        {keys.length === 0 ? (
          <p className="mt-3 text-ink-soft">Noch keiner angelegt.</p>
        ) : (
          <ul className="mt-3 border-b border-line">
            {keys.map(({ id, label, keyHint, createdAt, expiresAt, revokedAt, isActive, userName }) => (
              <li key={id} className="grid items-center gap-x-6 gap-y-1.5 border-t border-line py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto]">
                <div className="min-w-0">
                  <h3 className="text-base break-words">{label}</h3>
                  <p className="text-sm text-ink-soft">
                    {isAdmin && `${userName}, `}Schlüssel endet auf {keyHint}
                  </p>
                </div>
                <p className="text-sm text-ink-soft">
                  {revokedAt ? `Widerrufen am ${formatDate(revokedAt)}` : isActive ? `Gültig bis ${formatDate(expiresAt)}` : `Abgelaufen am ${formatDate(expiresAt)}`}
                  <span className="block">Angelegt am {formatDate(createdAt)}</span>
                </p>
                {isActive && (
                  <ConfirmDialog
                    trigger={
                      <Button variant="danger" size="small" className="h-11 justify-self-start sm:h-9">
                        Widerrufen<span className="sr-only">: {label}</span>
                      </Button>
                    }
                    title="Zugang widerrufen?"
                    description={`„${label}“ kommt danach sofort nicht mehr herein. Zurücknehmen lässt sich das nicht. Offene Vorschläge bleiben stehen.`}
                  >
                    <ActionForm action={revokeAgent} hidden={{ id }} label="Widerrufen" variant="danger" />
                  </ConfirmDialog>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="protokoll" className="mt-12">
        <h2 id="protokoll" className="text-xl">
          Protokoll
        </h2>
        <p className="mt-1 max-w-[68ch] text-ink-soft">
          Jeder Aufruf eines Agenten, die letzten {LOG_SHOWN}. Die Datenbank lässt hier nur Ergänzungen zu. Ändern oder löschen kann auch diese Anwendung nichts.
        </p>
        {log.length === 0 ? (
          <p className="mt-3 text-ink-soft">Noch kein Aufruf.</p>
        ) : (
          <ol className="mt-3 border-b border-line">
            {log.map(({ id, createdAt, agentLabel, userName, tool, outcome, summary }) => (
              <li key={id} className="grid gap-x-6 gap-y-0.5 border-t border-line py-2.5 text-sm sm:grid-cols-[9.5rem_7.5rem_minmax(0,1fr)]">
                <time dateTime={createdAt.toISOString()} className="text-ink-soft">
                  {formatDate(createdAt)}
                </time>
                <span className={cn('font-medium', TONE[outcome])}>{OUTCOME_LABELS[outcome]}</span>
                <div className="min-w-0">
                  <p className="break-words">{summary}</p>
                  <p className="break-words text-ink-soft">
                    {agentLabel}, Zugang von {userName}, <code>{tool}</code>
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  )
}
