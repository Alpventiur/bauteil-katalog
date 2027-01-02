/**
 * Was ein Agent vorschlagen kann. „Freigeben“ steht absichtlich nicht dabei: Dafür gibt es kein Werkzeug,
 * und die Datenbank ließe es auch nicht zu (src/db/agent-schema.ts).
 */
export const PROPOSAL_KINDS = ['anlegen', 'aendern', 'einreichen'] as const
export type ProposalKind = (typeof PROPOSAL_KINDS)[number]
export const PROPOSAL_KIND_LABELS: Record<ProposalKind, string> = { anlegen: 'Neuer Entwurf', aendern: 'Änderung', einreichen: 'Einreichen' }

export const PROPOSAL_STATUSES = ['offen', 'uebernommen', 'abgelehnt'] as const
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number]
export const PROPOSAL_STATUS_LABELS: Record<ProposalStatus, string> = { offen: 'Offen', uebernommen: 'Übernommen', abgelehnt: 'Abgelehnt' }

/** Ausgang eines Werkzeugaufrufs im Protokoll */
export const OUTCOMES = ['gelesen', 'vorgeschlagen', 'abgewiesen', 'gestoert'] as const
export type Outcome = (typeof OUTCOMES)[number]
export const OUTCOME_LABELS: Record<Outcome, string> = { gelesen: 'Gelesen', vorgeschlagen: 'Vorgeschlagen', abgewiesen: 'Abgewiesen', gestoert: 'Gestört' }
