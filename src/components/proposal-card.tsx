import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import { ActionForm } from './action-form.tsx'
import { BandDiff, FieldDiff } from './field-diff.tsx'
import { Field, Input } from './ui/field.tsx'
import { formatDate } from '@/lib/format.ts'
import { PROPOSAL_KIND_LABELS } from '@/lib/proposal.ts'
import { acceptProposal, rejectProposal } from '@/server/actions.ts'
import type { ProposalView } from '@/server/proposals.ts'

/** Ein offener Vorschlag. Vorher und Nachher kommen aus der Datenbank. Vom Agenten stammt nur die Begründung, und so ist sie auch beschriftet. */
export function ProposalCard({ view }: { view: ProposalView }) {
  const { proposal, workgroup, partName, partStatus, rows, isStale } = view
  const name = partName ?? proposal.after?.name ?? ''
  const isNew = proposal.kind === 'anlegen'
  const changed = rows.filter(row => row.isChanged)
  const same = rows.filter(row => !row.isChanged)
  const title = `proposal-${proposal.id}`
  return (
    <li>
      <article aria-labelledby={title} className="grid items-start gap-x-10 gap-y-6 rounded-2xl bg-surface p-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:p-6">
        <div className="grid min-w-0 gap-5">
          <div>
            <p className="text-sm font-medium text-accent">{PROPOSAL_KIND_LABELS[proposal.kind]}</p>
            <h3 id={title} className="mt-0.5 text-xl break-words hyphens-auto">
              {proposal.partId ? (
                <Link href={`/bauteil/${proposal.partId}`} className="underline decoration-line-strong decoration-1 underline-offset-4 hover:decoration-2">
                  {name}
                </Link>
              ) : (
                name
              )}
            </h3>
            <p className="mt-1 text-sm text-ink-soft">
              Agent {proposal.agentLabel}, Zugang von {proposal.userName}. Arbeitsgruppe {workgroup}, {formatDate(proposal.createdAt)}
            </p>
          </div>
          <BandDiff before={proposal.before} after={proposal.after} />
          <FieldDiff rows={changed} isNew={isNew} />
          {same.length > 0 && (
            <details>
              <summary className="w-fit text-sm text-ink-soft underline underline-offset-4 hover:text-ink">{same.length} Angaben bleiben gleich</summary>
              <dl className="mt-3 grid gap-x-10 gap-y-1.5 text-sm sm:grid-cols-2">
                {same.map(({ label, after }) => (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="text-ink-soft">{label}</dt>
                    <dd className="min-w-0 text-right break-words">{after}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>

        <div className="grid gap-5">
          <figure>
            <figcaption className="text-sm text-ink-soft">Begründung des Agenten</figcaption>
            <blockquote className="mt-1 break-words">{proposal.reason}</blockquote>
          </figure>
          {isStale ? (
            <p className="flex gap-2.5 rounded-xl bg-pending-soft p-3.5 text-sm text-pending">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>Das Bauteil hat sich seit diesem Vorschlag geändert. Übernehmen geht deshalb nicht mehr.</span>
            </p>
          ) : (
            <div className="grid gap-2.5">
              {partStatus === 'freigegeben' && <p className="text-sm text-ink-soft">Danach fehlt das Bauteil im Katalog, bis ein Admin es wieder freigibt.</p>}
              <ActionForm
                action={acceptProposal}
                hidden={{ id: proposal.id }}
                label={
                  <>
                    Übernehmen<span className="sr-only">: {name}</span>
                  </>
                }
              />
            </div>
          )}
          <ActionForm
            action={rejectProposal}
            hidden={{ id: proposal.id }}
            variant="outline"
            className="border-t border-line pt-4"
            label={
              <>
                Ablehnen<span className="sr-only">: {name}</span>
              </>
            }
          >
            <Field id={`comment-${proposal.id}`} label="Hinweis an den Agenten (freiwillig)">
              {attributes => <Input {...attributes} name="comment" maxLength={300} autoComplete="off" />}
            </Field>
          </ActionForm>
        </div>
      </article>
    </li>
  )
}
