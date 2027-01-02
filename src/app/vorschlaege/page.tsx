import { Bot } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ProposalCard } from '@/components/proposal-card.tsx'
import { Button } from '@/components/ui/button.tsx'
import { ProposalBadge } from '@/components/ui/status-badge.tsx'
import { formatDate } from '@/lib/format.ts'
import { PROPOSAL_KIND_LABELS } from '@/lib/proposal.ts'
import { requireRole } from '@/server/access.ts'
import { loadProposals } from '@/server/proposals.ts'

export const metadata: Metadata = { title: 'Vorschläge' }

export default async function ProposalsPage() {
  const access = await requireRole('/vorschlaege', 'bearbeiter', 'admin')
  const { open, decided } = await loadProposals(access)
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">Vorschläge</h1>
          <p className="mt-2 max-w-[65ch] text-lg text-ink-soft">Was Agenten ändern möchten. Ausgeführt wird es erst, wenn Sie es übernehmen, und dann mit Ihrem Namen.</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/agenten">
            <Bot aria-hidden />
            Agenten und Protokoll
          </Link>
        </Button>
      </div>

      <section aria-labelledby="offen" className="mt-9">
        <h2 id="offen" className="text-xl">
          {open.length === 1 ? 'Ein offener Vorschlag' : `${open.length} offene Vorschläge`}
        </h2>
        {open.length === 0 && <p className="mt-4 rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center text-lg">Gerade wartet nichts auf Ihre Entscheidung.</p>}
        <ul className="mt-4 grid grid-cols-1 gap-5">
          {open.map(view => (
            <ProposalCard key={view.proposal.id} view={view} />
          ))}
        </ul>
      </section>

      {decided.length > 0 && (
        <section aria-labelledby="entschieden" className="mt-12">
          <h2 id="entschieden" className="text-xl">
            Zuletzt entschieden
          </h2>
          <ul className="mt-3 border-b border-line">
            {decided.map(({ proposal, partName, rows }) => (
              <li key={proposal.id} className="grid items-start gap-x-6 gap-y-1.5 border-t border-line py-3.5 sm:grid-cols-[9rem_minmax(0,1fr)_13rem]">
                <ProposalBadge status={proposal.status} />
                <div className="min-w-0">
                  <p className="font-medium break-words">
                    {PROPOSAL_KIND_LABELS[proposal.kind]}:{' '}
                    {proposal.partId ? (
                      <Link href={`/bauteil/${proposal.partId}`} className="underline decoration-line-strong decoration-1 underline-offset-4 hover:decoration-2">
                        {partName}
                      </Link>
                    ) : (
                      proposal.after?.name
                    )}
                  </p>
                  {proposal.kind === 'aendern' && (
                    <p className="text-sm break-words text-ink-soft">
                      {rows
                        .filter(row => row.isChanged)
                        .map(({ label, before, after }) => `${label}: ${before ?? 'ohne Angabe'} → ${after ?? 'entfällt'}`)
                        .join(', ')}
                    </p>
                  )}
                  <p className="text-sm text-ink-soft">
                    Agent {proposal.agentLabel}, Zugang von {proposal.userName}
                  </p>
                  {proposal.decisionComment && <p className="mt-1 text-sm break-words">„{proposal.decisionComment}“</p>}
                </div>
                <p className="text-sm text-ink-soft sm:text-right">
                  {proposal.decidedName}
                  <span className="block">{proposal.decidedAt && formatDate(proposal.decidedAt)}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
