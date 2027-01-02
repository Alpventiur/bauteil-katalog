import { cva } from 'class-variance-authority'
import { BadgeCheck, CircleSlash, Hourglass, PencilLine } from 'lucide-react'
import { PROPOSAL_STATUS_LABELS, type ProposalStatus } from '@/lib/proposal.ts'
import { STATUS_LABELS, type Status } from '@/lib/roles.ts'

const badge = cva('inline-flex h-7 w-fit items-center gap-1.5 rounded-full px-2.5 text-sm font-medium whitespace-nowrap [&_svg]:size-4', {
  variants: { tone: { draft: 'bg-draft-soft text-draft', pending: 'bg-pending-soft text-pending', released: 'bg-released-soft text-released' } },
})
const STATUS = { entwurf: [PencilLine, 'draft'], eingereicht: [Hourglass, 'pending'], freigegeben: [BadgeCheck, 'released'] } as const
const PROPOSAL = { offen: [Hourglass, 'pending'], uebernommen: [BadgeCheck, 'released'], abgelehnt: [CircleSlash, 'draft'] } as const

export function StatusBadge({ status }: { status: Status }) {
  const [Icon, tone] = STATUS[status]
  return (
    <span className={badge({ tone })}>
      <Icon aria-hidden />
      {STATUS_LABELS[status]}
    </span>
  )
}

export function ProposalBadge({ status }: { status: ProposalStatus }) {
  const [Icon, tone] = PROPOSAL[status]
  return (
    <span className={badge({ tone })}>
      <Icon aria-hidden />
      {PROPOSAL_STATUS_LABELS[status]}
    </span>
  )
}
