/**
 * Absichtliche Fehler für den Selbstbeweis. Jeder ist klein und könnte so passieren: ein Recht zu viel, eine vergessene Bedingung, zwei vertauschte Werte.
 * Eingebaut wird immer nur einer, in einer Wegwerf-Kopie (selbstbeweis.ts). Alle bestehen Typprüfung und Bau, sonst wäre es zu leicht.
 */
export interface Fault {
  id: string
  /** Wo im System der Fehler sitzt */
  layer: string
  /** Was ein Mensch davon merken würde */
  title: string
  edits: readonly { file: string; find: string; replace: string }[]
  /** Falls ihn beim ersten Lauf keine Art gefunden hat: was seitdem dazukam */
  added?: string
}

export const FAULTS: readonly Fault[] = [
  {
    id: 'agent-schreibrecht',
    layer: 'Recht in der Datenbank',
    title: 'Der Agent bekommt versehentlich das Recht, Bauteile zu ändern',
    edits: [{ file: 'drizzle/0010_agent_rechte.sql', find: 'GRANT SELECT ON katalog.part, katalog.manufacturer, katalog.workgroup TO katalog_agent;', replace: 'GRANT SELECT ON katalog.part, katalog.manufacturer, katalog.workgroup TO katalog_agent; GRANT UPDATE ON katalog.part TO katalog_agent;' }],
  },
  {
    id: 'fremde-entwuerfe',
    layer: 'Zugriffsregel',
    title: 'Eine Arbeitsgruppe sieht die Entwürfe der anderen',
    edits: [{
      file: 'drizzle/0009_agent_regeln.sql',
      find: `(status = 'freigegeben' and (select app.role()) in ('gast', 'bearbeiter', 'admin')) or ((select app.role()) = 'bearbeiter' and workgroup_id = (select app.workgroup_id()))`,
      replace: `(status = 'freigegeben' and (select app.role()) in ('gast', 'bearbeiter', 'admin')) or ((select app.role()) = 'bearbeiter')`,
    }],
  },
  {
    id: 'agent-behauptet',
    layer: 'Zugriffsregel',
    title: 'Die Datenbank glaubt dem Agenten, wenn er sich als Admin ausgibt',
    edits: [{
      file: 'drizzle/0008_agent_person.sql',
      find: `THEN (SELECT role FROM app.agent_person()) ELSE nullif(current_setting('app.role', true), '') END`,
      replace: `THEN coalesce(nullif(current_setting('app.role', true), ''), (SELECT role FROM app.agent_person())) ELSE nullif(current_setting('app.role', true), '') END`,
    }],
  },
  {
    id: 'veralteter-vorschlag',
    layer: 'Auslöser in der Datenbank',
    title: 'Ein Vorschlag lässt sich übernehmen, obwohl sich das Bauteil inzwischen geändert hat',
    edits: [{ file: 'drizzle/0010_agent_rechte.sql', find: 'WHERE id = OLD.part_id AND version = OLD.part_version FOR UPDATE', replace: 'WHERE id = OLD.part_id FOR UPDATE' }],
  },
  {
    id: 'letzter-gewinnt',
    layer: 'Versionsvergleich',
    title: 'Speichern zwei dasselbe Bauteil, überschreibt der Zweite still den Ersten',
    edits: [{ file: 'src/server/part-writes.ts', find: '.where(and(eq(part.id, target.id), eq(part.version, target.version)))', replace: '.where(eq(part.id, target.id))' }],
  },
  {
    id: 'bereich-falsch',
    layer: 'Fachliche Rechnung',
    title: 'Der Vergleich nennt einen gemeinsamen Bereich, in dem nicht alle Bauteile arbeiten',
    edits: [{ file: 'src/lib/spectrum.ts', find: 'const from = Math.max(...bands', replace: 'const from = Math.min(...bands' }],
  },
  {
    id: 'versteckter-text',
    layer: 'Anschluss für Agenten',
    title: 'Unsichtbare Anweisungen in einer Beschreibung kommen beim Agenten an',
    edits: [{ file: 'src/lib/visible-text.ts', find: '[\\p{C}\\p{Default_Ignorable_Code_Point}]', replace: '[\\p{Cc}]' }],
  },
  {
    id: 'zwischenspeicher',
    layer: 'Schnittstelle',
    title: 'Antworten dürfen zwischengespeichert werden und könnten bei jemand anderem landen',
    edits: [{ file: 'src/app/api/v1/[...path]/route.ts', find: `'private, no-store'`, replace: `'public, max-age=60'` }],
  },
  {
    id: 'verlorener-klick',
    layer: 'Bedienung',
    title: 'Von zwei schnellen Klicks zählt nur einer, wenn die Verbindung langsam ist',
    edits: [{ file: 'src/components/selection.tsx', find: 'const next = toggleCompare(ids, id)', replace: 'const next = toggleCompare(loaded, id)' }],
  },
  {
    id: 'vertauscht',
    layer: 'Anzeige',
    title: 'Vorher und Nachher sind vertauscht, bevor jemand einen Vorschlag übernimmt',
    edits: [
      { file: 'src/components/field-diff.tsx', find: `{before ?? 'ohne Angabe'}`, replace: `{after ?? 'ohne Angabe'}` },
      { file: 'src/components/field-diff.tsx', find: `{after ?? 'entfällt'}`, replace: `{before ?? 'entfällt'}` },
    ],
  },
  {
    id: 'kontrast',
    layer: 'Farbe',
    title: 'Graue Schrift ist zu hell und für viele nicht mehr lesbar',
    edits: [{ file: 'src/app/globals.css', find: '--ink-soft: light-dark(#435861, #a3b5bc);', replace: '--ink-soft: light-dark(#8fa1a8, #a3b5bc);' }],
  },
  {
    id: 'beschriftung',
    layer: 'Beschriftung',
    title: 'Das Suchfeld hat für Vorleseprogramme keine Beschriftung mehr, nur noch den Platzhalter',
    edits: [{ file: 'src/app/page.tsx', find: '<label htmlFor="q" className="sr-only">', replace: '<label htmlFor="suche" className="sr-only">' }],
    added: 'Beim ersten Lauf hat ihn keine Art bemerkt: axe lässt einen Platzhalter als Beschriftung gelten. Seitdem muss jedes Feld eine echte haben.',
  },
  {
    id: 'verschoben',
    layer: 'Layout',
    title: 'Die Preise im Katalog rutschen in die Spalte daneben',
    edits: [{ file: 'src/components/part-row.tsx', find: 'flex-1 font-medium lg:text-right', replace: 'flex-1 font-medium lg:-ml-16' }],
  },
  {
    id: 'langsame-abfrage',
    layer: 'Abfrage',
    title: 'Für jede Zeile der Trefferliste fragt der Server die Datenbank noch einmal',
    edits: [{
      file: 'src/server/parts.ts',
      find: '.limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE)\n',
      replace: '.limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE)\n  for (const row of rows) await tx.select().from(manufacturer).where(eq(manufacturer.id, row.manufacturerId))\n',
    }],
    added: 'Das Tempo allein verrät ihn nicht, er macht die Seite nur etwa ein Fünftel langsamer. Seitdem zählt der Prüfstand auch die Abfragen je Aufruf.',
  },
]

/** Baut den Fehler in einen Text ein. Die Stelle muss es genau einmal geben, sonst passt der Fehler nicht mehr zum Code. */
export function plant(source: string, { file, find, replace }: Fault['edits'][number]): string {
  const places = source.split(find).length - 1
  if (places !== 1) throw new Error(`${file}: Die Stelle für den Fehler gibt es ${places}-mal statt einmal: ${find.trim().slice(0, 80)}`)
  return source.replace(find, () => replace)
}
