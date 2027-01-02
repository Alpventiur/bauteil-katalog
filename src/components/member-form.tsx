'use client'

import { useState } from 'react'
import { ActionForm } from './action-form.tsx'
import { Select } from './ui/field.tsx'
import { ROLE_LABELS, ROLES, type Role } from '@/lib/roles.ts'
import { setMember } from '@/server/actions.ts'

interface Props {
  userId: string
  name: string
  role: Role
  workgroupId: number | null
  workgroups: readonly { id: number; name: string }[]
}

export function MemberForm({ userId, name, role: initialRole, workgroupId, workgroups }: Props) {
  const [role, setRole] = useState<Role>(initialRole)
  const [group, setGroup] = useState(workgroupId?.toString() ?? '')
  return (
    <ActionForm action={setMember} hidden={{ userId }} label="Speichern" variant="outline" className="items-center sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] [&>p]:sm:col-span-3">
      <Select name="role" aria-label={`Rolle von ${name}`} value={role} onChange={event => setRole(event.target.value as Role)}>
        {ROLES.map(value => (
          <option key={value} value={value}>
            {ROLE_LABELS[value]}
          </option>
        ))}
      </Select>
      <Select name="workgroupId" aria-label={`Arbeitsgruppe von ${name}`} value={role === 'bearbeiter' ? group : ''} disabled={role !== 'bearbeiter'} onChange={event => setGroup(event.target.value)} className="disabled:opacity-60">
        <option value="">{role === 'bearbeiter' ? 'Arbeitsgruppe wählen' : 'keine Arbeitsgruppe'}</option>
        {workgroups.map(({ id, name: label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </Select>
    </ActionForm>
  )
}
