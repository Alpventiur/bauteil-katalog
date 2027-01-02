/** Die sieben Arten von Prüfungen und die Form ihrer Ergebnisse. */
export const KINDS = {
  regeln: { label: 'Regeln', question: 'Rechnet und prüft der Code richtig, auch bei Unsinn?', with: 'node:test, ohne Datenbank und Browser' },
  datenbank: { label: 'Datenbank', question: 'Verweigert PostgreSQL selbst, was nicht erlaubt ist?', with: 'node:test, mit SQL direkt an PostgreSQL' },
  ablauf: { label: 'Abläufe', question: 'Kommt ein Mensch von Anfang bis Ende durch?', with: 'Playwright, Chromium' },
  schnittstelle: { label: 'Schnittstellen', question: 'Halten sich REST und MCP an ihre Zusagen?', with: 'Playwright, ohne Oberfläche' },
  barrierefrei: { label: 'Barrierefreiheit', question: 'Geht es auch mit Tastatur, wenig Sehkraft und 360 Pixeln?', with: 'axe nach WCAG 2.2 AA, Tastatur' },
  bilder: { label: 'Bildvergleich', question: 'Sieht etwas anders aus als vorher?', with: 'Playwright, Bildpunkt für Bildpunkt' },
  last: { label: 'Last', question: 'Bleibt es bei zehn Gleichzeitigen schnell und richtig?', with: 'zehn Anfragen gleichzeitig, ein Rechner' },
} as const
export type Kind = keyof typeof KINDS
export const KIND_LIST = Object.keys(KINDS) as Kind[]

/** Messwert aus tests/last.spec.ts, Zeiten in Millisekunden */
export interface Measure {
  name: string
  anzahl: number
  fehler: number
  median: number
  p95: number
  grenze: number
  /** Mitte der Vorlage */
  vorlage?: number
  /** Anweisungen an die Datenbank je Aufruf */
  abfragen: number
  abfragenVorlage?: number
}

export interface Check {
  kind: Kind
  name: string
  ok: boolean
  ms: number
  message?: string
  measure?: Measure
  /** Beim Bildvergleich: Pfade zu Vorlage, jetzigem Bild und Unterschied */
  images?: { expected?: string; actual?: string; diff?: string }
}

export type Durations = Partial<Record<Kind | 'bau', number>>
export interface Run {
  checks: Check[]
  durations: Durations
}
export const failuresOf = ({ checks }: Pick<Run, 'checks'>, kind: Kind): Check[] => checks.filter(check => check.kind === kind && !check.ok)
