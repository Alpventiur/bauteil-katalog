export const ROLES = ['gast', 'bearbeiter', 'admin'] as const
export type Role = (typeof ROLES)[number]
export const ROLE_LABELS: Record<Role, string> = { gast: 'Gast', bearbeiter: 'Bearbeiter', admin: 'Admin' }

/** Der Weg eines Bauteils: Bearbeiter reichen ein, nur Admins geben frei. */
export const STATUSES = ['entwurf', 'eingereicht', 'freigegeben'] as const
export type Status = (typeof STATUSES)[number]
export const STATUS_LABELS: Record<Status, string> = { entwurf: 'Entwurf', eingereicht: 'Eingereicht', freigegeben: 'Freigegeben' }

/**
 * Wer gerade zugreift. Entsteht nur auf dem Server aus Sitzung und Mitgliedschaft (src/server/access.ts)
 * und geht mit jeder Transaktion an die Datenbank (src/db/access.ts).
 * „agent“ ist nur gesetzt, wenn ein Agent im Namen dieser Person zugreift (src/server/agent-access.ts).
 */
export type Access = Person & { agent?: AgentIdentity }

type Person =
  | { role: 'gast'; userId: string | null; name: string | null; workgroupId: null; workgroup: null }
  | { role: 'bearbeiter'; userId: string; name: string; workgroupId: number; workgroup: string }
  | { role: 'admin'; userId: string; name: string; workgroupId: null; workgroup: null }

export interface AgentIdentity {
  id: number
  label: string
  keyHash: string
}

export const GUEST: Access = { role: 'gast', userId: null, name: null, workgroupId: null, workgroup: null }
