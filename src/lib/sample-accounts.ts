import type { Role } from './roles.ts'

/**
 * Mitgelieferte Beispielkonten. Das Passwort steht bewusst offen hier und auf der Anmeldeseite:
 * Es schützt nur Beispieldaten auf dem eigenen Rechner. Für einen echten Einsatz fällt diese Datei weg.
 */
export const SAMPLE_PASSWORD = 'beispiel-bauteil-katalog'

export interface SampleAccount {
  id: string
  name: string
  email: string
  role: Role
  workgroup: 'Optik' | 'Elektronik' | null
  hint: string
}

export const SAMPLE_ACCOUNTS: readonly SampleAccount[] = [
  { id: 'konto-optik', name: 'Ines Brandt', email: 'optik@katalog.example', role: 'bearbeiter', workgroup: 'Optik', hint: 'Bearbeiterin, Arbeitsgruppe Optik' },
  { id: 'konto-elektronik', name: 'Jonas Keller', email: 'elektronik@katalog.example', role: 'bearbeiter', workgroup: 'Elektronik', hint: 'Bearbeiter, Arbeitsgruppe Elektronik' },
  { id: 'konto-admin', name: 'Ada Lindner', email: 'admin@katalog.example', role: 'admin', workgroup: null, hint: 'Admin, gibt frei und vergibt Rollen' },
  { id: 'konto-neu', name: 'Tom Weiss', email: 'neu@katalog.example', role: 'gast', workgroup: null, hint: 'Konto ohne Rechte, sieht dasselbe wie ein Gast' },
]
