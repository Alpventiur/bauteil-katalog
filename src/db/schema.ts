import { sql } from 'drizzle-orm'
import { check, foreignKey, index, integer, jsonb, pgPolicy, pgRole, pgSchema, text, timestamp, unique, varchar } from 'drizzle-orm/pg-core'
import { CATEGORY_KEYS, type Specs } from '../lib/categories.ts'
import { ROLES, STATUSES } from '../lib/roles.ts'
import { user } from './auth-schema.ts'

/**
 * Tabellen und Zugriffsregeln des Katalogs.
 *
 * Jede Regel (Policy) fragt drei Werte ab, die src/db/access.ts zu Beginn jeder Transaktion setzt:
 * app.role(), app.workgroup_id() und app.user_id(). Fehlen sie, trifft keine Regel zu und es kommt nichts zurück.
 */
export const katalog = pgSchema('katalog')

/** Mit dieser Rolle verbindet sich die Anwendung. Angelegt wird sie in scripts/lib/database.ts, ohne Eigentum an irgendeiner Tabelle. */
export const appRole = pgRole('katalog_app').existing()
/** Ihr gehören die Tabellen. Auch für sie gelten die Regeln (FORCE), deshalb braucht sie für neue Mitglieder eine eigene. */
export const ownerRole = pgRole('katalog_owner').existing()
/** Mit dieser Rolle verbindet sich der MCP-Anschluss. Sie liest Bauteile nach denselben Regeln und darf keines ändern (src/db/agent-schema.ts). */
export const agentRole = pgRole('katalog_agent').existing()

export const roleEnum = katalog.enum('role', ROLES)
export const statusEnum = katalog.enum('status', STATUSES)
export const categoryEnum = katalog.enum('category', CATEGORY_KEYS)
export const eventEnum = katalog.enum('event', ['angelegt', 'geaendert', 'eingereicht', 'freigegeben', 'zurueckgegeben'])

export const isAdmin = sql`(select app.role()) = 'admin'`
export const isOwnGroup = sql`(select app.role()) = 'bearbeiter' and workgroup_id = (select app.workgroup_id())`
const isKnown = sql`(select app.role()) in ('gast', 'bearbeiter', 'admin')`

export const workgroup = katalog.table(
  'workgroup',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: varchar({ length: 60 }).notNull().unique(),
  },
  () => [pgPolicy('workgroup_read', { for: 'select', to: [appRole, agentRole], using: isKnown })],
)

export const manufacturer = katalog.table(
  'manufacturer',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    slug: varchar({ length: 40 }).notNull().unique(),
    name: varchar({ length: 80 }).notNull(),
  },
  () => [pgPolicy('manufacturer_read', { for: 'select', to: [appRole, agentRole], using: isKnown })],
)

/** Welche Rolle ein Konto hat und zu welcher Arbeitsgruppe es gehört. */
export const member = katalog.table(
  'member',
  {
    userId: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    email: text().notNull(),
    role: roleEnum().notNull().default('gast'),
    workgroupId: integer('workgroup_id').references(() => workgroup.id),
  },
  () => [
    check('member_group_only_for_editors', sql`(role = 'bearbeiter') = (workgroup_id is not null)`),
    pgPolicy('member_read', { for: 'select', to: appRole, using: sql`user_id = (select app.user_id()) or ${isAdmin}` }),
    // Wer sich zum ersten Mal anmeldet, kommt über einen Auslöser dazu (drizzle/0006_neue_konten.sql), und immer als Gast.
    pgPolicy('member_join', { for: 'insert', to: ownerRole, withCheck: sql`role = 'gast' and workgroup_id is null` }),
    // Nur für app.agent_person() (drizzle/0008_agent_person.sql): die eine Person, zu deren Zugang der genannte Hashwert gehört.
    pgPolicy('member_of_agent', { for: 'select', to: ownerRole, using: sql`user_id in (select user_id from agent.access)` }),
    // Niemand ändert die eigene Rolle. So bleibt immer mindestens ein Admin übrig. Dass der Ändernde in diesem Augenblick
    // wirklich noch Admin ist, prüft zusätzlich ein Auslöser (drizzle/0004_rollen.sql), auch wenn zwei gleichzeitig ändern.
    pgPolicy('member_update', { for: 'update', to: appRole, using: sql`${isAdmin} and user_id <> (select app.user_id())`, withCheck: isAdmin }),
  ],
)

export const part = katalog.table(
  'part',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    workgroupId: integer('workgroup_id').notNull().references(() => workgroup.id),
    manufacturerId: integer('manufacturer_id').notNull().references(() => manufacturer.id),
    category: categoryEnum().notNull(),
    articleNumber: varchar('article_number', { length: 40 }).notNull(),
    name: varchar({ length: 120 }).notNull(),
    description: text().notNull().default(''),
    status: statusEnum().notNull().default('entwurf'),
    /** Nutzbarer Bereich in Nanometern. Leer bei Bauteilen ohne Bezug zu Licht, etwa Verstärkern. */
    wavelengthMin: integer('wavelength_min'),
    wavelengthMax: integer('wavelength_max'),
    priceCents: integer('price_cents').notNull(),
    temperatureMin: integer('temperature_min').notNull(),
    temperatureMax: integer('temperature_max').notNull(),
    specs: jsonb().$type<Specs>().notNull().default({}),
    /** Zählt bei jeder Änderung hoch. Daran erkennt die Anwendung, ob jemand anders schneller war. */
    version: integer().notNull().default(1),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
  },
  table => [
    // Nur innerhalb der Gruppe eindeutig. Sonst verriete die Fehlermeldung, dass eine andere Gruppe die Nummer schon als Entwurf hat.
    unique('part_article_number_per_group').on(table.workgroupId, table.articleNumber),
    unique('part_id_and_group').on(table.id, table.workgroupId),
    index('part_status_category_idx').on(table.status, table.category),
    index('part_wavelength_idx').on(table.wavelengthMin, table.wavelengthMax),
    check('part_wavelength_range', sql`(wavelength_min is null) = (wavelength_max is null) and (wavelength_min is null or wavelength_min <= wavelength_max)`),
    check('part_temperature_range', sql`temperature_min <= temperature_max`),
    check('part_price_not_negative', sql`price_cents >= 0`),

    // Auch für Agenten: dieselbe Regel, keine Kopie. Die drei Regeln zum Schreiben darunter gelten für sie nicht.
    pgPolicy('part_read', { for: 'select', to: [appRole, agentRole], using: sql`(status = 'freigegeben' and ${isKnown}) or (${isOwnGroup}) or ${isAdmin}` }),
    // Bearbeiter schreiben nur in der eigenen Gruppe und nie mit dem Stand „freigegeben“. Freigeben kann nur ein Admin.
    pgPolicy('part_insert', { for: 'insert', to: appRole, withCheck: sql`(${isOwnGroup} and status <> 'freigegeben') or ${isAdmin}` }),
    pgPolicy('part_update', { for: 'update', to: appRole, using: sql`(${isOwnGroup}) or ${isAdmin}`, withCheck: sql`(${isOwnGroup} and status <> 'freigegeben') or ${isAdmin}` }),
    pgPolicy('part_delete', { for: 'delete', to: appRole, using: sql`(${isOwnGroup} and status = 'entwurf') or ${isAdmin}` }),
  ],
)

/** Verlauf eines Bauteils. Immer nur für die eigene Gruppe und Admins, auch wenn das Bauteil selbst freigegeben ist. */
export const partEvent = katalog.table(
  'part_event',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    partId: integer('part_id').notNull(),
    workgroupId: integer('workgroup_id').notNull(),
    kind: eventEnum().notNull(),
    comment: text(),
    actorId: text('actor_id'),
    actorName: text('actor_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    // Bauteil und Gruppe müssen zusammenpassen, sonst ließe sich ein Eintrag an ein fremdes Bauteil hängen.
    foreignKey({ name: 'part_event_part_fk', columns: [table.partId, table.workgroupId], foreignColumns: [part.id, part.workgroupId] }).onDelete('cascade'),
    index('part_event_part_idx').on(table.partId),
    pgPolicy('part_event_read', { for: 'select', to: appRole, using: sql`(${isOwnGroup}) or ${isAdmin}` }),
    // Wer einträgt, steht mit eigenem Konto und dem Namen aus der Mitgliederliste im Verlauf. „Freigegeben“ und „Zurückgegeben“ trägt nur ein Admin ein.
    pgPolicy('part_event_insert', {
      for: 'insert',
      to: appRole,
      withCheck: sql`((${isOwnGroup} and kind not in ('freigegeben', 'zurueckgegeben')) or ${isAdmin}) and actor_id = (select app.user_id()) and actor_name = (select name from katalog.member where user_id = (select app.user_id()))`,
    }),
  ],
)
