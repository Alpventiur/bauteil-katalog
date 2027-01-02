import { sql } from 'drizzle-orm'
import type { Metadata } from 'next'
import { withAccess } from '@/db/access.ts'
import { db } from '@/db/client.ts'
import { workgroup } from '@/db/schema.ts'
import { ROLE_LABELS, STATUS_LABELS, STATUSES } from '@/lib/roles.ts'
import { getAccess } from '@/server/access.ts'

export const metadata: Metadata = { title: 'Blick in die Datenbank' }

const QUERY = `select workgroup.name, part.status, count(*)
from katalog.part
join katalog.workgroup on workgroup.id = part.workgroup_id
group by workgroup.name, part.status`

/** Zum Anfassen: dieselbe Abfrage ohne jeden Filter liefert je nach Anmeldung etwas anderes. */
export default async function InsightPage() {
  const access = await getAccess()
  const { counts, groups, policies } = await withAccess(db, access, async tx => ({
    counts: (await tx.execute<{ name: string; status: string; count: string }>(sql.raw(QUERY))).rows,
    groups: (await tx.select({ name: workgroup.name }).from(workgroup).orderBy(workgroup.id)).map(({ name }) => name),
    policies: (await tx.execute<{ policyname: string; cmd: string; qual: string | null; with_check: string | null }>(sql`select policyname, cmd, qual, with_check from pg_policies where schemaname = 'katalog' and tablename = 'part' order by policyname`)).rows,
  }))
  const value = (group: string, status: string) => Number(counts.find(row => row.name === group && row.status === status)?.count ?? 0)

  return (
    <>
      <h1 className="text-3xl">Blick in die Datenbank</h1>
      <p className="mt-2 max-w-[66ch] text-lg text-ink-soft">
        Die Abfrage unten hat keinen Filter. Trotzdem liefert PostgreSQL nur, was zur Rolle passt. Wer sich mit einem anderen Beispielkonto anmeldet, sieht hier andere Zahlen.
      </p>

      <div className="mt-9 grid grid-cols-1 items-start gap-x-14 gap-y-10 lg:grid-cols-2">
        <section aria-labelledby="ergebnis">
          <h2 id="ergebnis" className="text-xl">
            Ergebnis als {ROLE_LABELS[access.role]}
            {access.workgroup ? `, Arbeitsgruppe ${access.workgroup}` : ''}
          </h2>
          <table className="mt-3 w-full border-b border-line text-left">
            <thead>
              <tr>
                <th scope="col" className="py-2.5 text-sm font-normal text-ink-soft">
                  Arbeitsgruppe
                </th>
                {STATUSES.map(status => (
                  <th key={status} scope="col" className="py-2.5 pl-3 text-right text-sm font-normal text-ink-soft">
                    {STATUS_LABELS[status]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map(group => (
                <tr key={group} className="border-t border-line">
                  <th scope="row" className="py-2.5 font-medium">
                    {group}
                  </th>
                  {STATUSES.map(status => (
                    <td key={status} className={`py-2.5 pl-3 text-right ${value(group, status) === 0 ? 'text-ink-soft' : 'font-medium'}`}>
                      {value(group, status)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="abfrage">
          <h2 id="abfrage" className="text-xl">
            Die Abfrage
          </h2>
          <Code label="Abfrage">{QUERY}</Code>
          <h2 className="mt-7 text-xl">Vorher gesetzt, nur für diese Transaktion</h2>
          <Code label="Gesetzte Werte">{`app.role         = ${access.role}\napp.workgroup_id = ${access.workgroupId ?? '(leer)'}\napp.user_id      = ${access.userId ?? '(leer)'}`}</Code>
        </section>
      </div>

      <section aria-labelledby="regeln" className="mt-12">
        <h2 id="regeln" className="text-xl">
          Die Regeln für Bauteile
        </h2>
        <p className="mt-1 text-ink-soft">Gerade aus PostgreSQL gelesen (pg_policies).</p>
        <dl className="mt-3 border-b border-line">
          {policies.map(({ policyname, cmd, qual, with_check }) => (
            <div key={policyname} className="grid grid-cols-1 gap-x-8 gap-y-1 border-t border-line py-3 lg:grid-cols-[12rem_minmax(0,1fr)]">
              <dt className="font-medium">{{ SELECT: 'Lesen', INSERT: 'Anlegen', UPDATE: 'Ändern', DELETE: 'Löschen' }[cmd] ?? cmd}</dt>
              <dd className="grid gap-1 text-sm break-words text-ink-soft">
                {qual && <code>Welche Zeilen: {qual}</code>}
                {with_check && <code>Welches Ergebnis: {with_check}</code>}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  )
}

const Code = ({ label, children }: { label: string; children: string }) => (
  <pre tabIndex={0} role="region" aria-label={label} className="mt-3 overflow-x-auto rounded-xl bg-surface p-4 text-sm">
    <code>{children}</code>
  </pre>
)
