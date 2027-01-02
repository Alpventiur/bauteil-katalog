import { hashPassword } from 'better-auth/crypto'
import { eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { SAMPLE_ACCOUNTS, SAMPLE_PASSWORD } from '../lib/sample-accounts.ts'
import { account, user } from './auth-schema.ts'
import { manufacturer, member, part, partEvent, workgroup } from './schema.ts'
import { ELEKTRONIK, MANUFACTURERS, OPTIK } from './seed-data.ts'

const byKey = <T, K extends keyof T>(rows: T[], key: K) => (value: T[K]): T => {
  const found = rows.find(row => row[key] === value)
  if (!found) throw new Error(`Beispieldaten: ${String(value)} fehlt`)
  return found
}

/** Spielt die Beispieldaten in eine leere Datenbank ein, alles oder nichts. */
export async function seed(db: NodePgDatabase): Promise<void> {
  const password = await hashPassword(SAMPLE_PASSWORD)
  await db.transaction(async tx => {
    const groupByName = byKey(await tx.insert(workgroup).values([{ name: 'Optik' }, { name: 'Elektronik' }]).returning(), 'name')
    const manufacturerBySlug = byKey(await tx.insert(manufacturer).values([...MANUFACTURERS]).returning(), 'slug')

    for (const { id, name, email, role, workgroup: group } of SAMPLE_ACCOUNTS) {
      await tx.insert(user).values({ id, name, email, emailVerified: true })
      await tx.insert(account).values({ id: `${id}-passwort`, accountId: id, providerId: 'credential', userId: id, password })
      // Der Auslöser hat das neue Konto schon als Gast eingetragen. Die Beispieldaten geben ihm gleich die richtige Rolle.
      await tx.delete(member).where(eq(member.userId, id))
      await tx.insert(member).values({ userId: id, name, email, role, workgroupId: group ? groupByName(group).id : null })
    }

    const admin = byKey([...SAMPLE_ACCOUNTS], 'role')('admin')
    for (const [group, parts] of [['Optik', OPTIK], ['Elektronik', ELEKTRONIK]] as const) {
      const workgroupId = groupByName(group).id
      const editor = byKey([...SAMPLE_ACCOUNTS], 'workgroup')(group)
      for (const { manufacturer: slug, wavelength, price, temperature, ...values } of parts) {
        const released = values.status === 'freigegeben'
        const [row] = await tx
          .insert(part)
          .values({
            ...values,
            workgroupId,
            manufacturerId: manufacturerBySlug(slug).id,
            wavelengthMin: wavelength?.[0] ?? null,
            wavelengthMax: wavelength?.[1] ?? null,
            priceCents: Math.round(price * 100),
            temperatureMin: temperature[0],
            temperatureMax: temperature[1],
            createdBy: editor.id,
            releasedAt: released ? new Date() : null,
          })
          .returning({ id: part.id })
        if (!row) throw new Error('Beispieldaten: Bauteil fehlt')
        const event = (kind: 'angelegt' | 'eingereicht' | 'freigegeben', actor: { id: string; name: string }) => ({ partId: row.id, workgroupId, kind, actorId: actor.id, actorName: actor.name })
        await tx.insert(partEvent).values([
          event('angelegt', editor),
          ...(values.status === 'entwurf' ? [] : [event('eingereicht', editor)]),
          ...(released ? [event('freigegeben', admin)] : []),
        ])
      }
    }
  })
}
