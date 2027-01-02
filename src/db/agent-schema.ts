import { sql } from 'drizzle-orm'
import { char, check, foreignKey, index, integer, jsonb, pgPolicy, pgSchema, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core'
import type { FormValues } from '../lib/part-input.ts'
import { OUTCOMES, PROPOSAL_KINDS, PROPOSAL_STATUSES } from '../lib/proposal.ts'
import { user } from './auth-schema.ts'
import { agentRole, appRole, isAdmin, isOwnGroup, ownerRole, part, workgroup } from './schema.ts'

/**
 * Tabellen und Zugriffsregeln für Agenten: wer einen Zugang hat, was vorgeschlagen ist, was aufgerufen wurde.
 *
 * Hier treffen sich zwei Datenbankrollen, und keine kann die Arbeit der anderen tun:
 * katalog_agent (der MCP-Anschluss) legt Vorschläge und Protokoll an, entscheidet aber nichts und ändert kein Bauteil.
 * katalog_app (die Oberfläche, also ein Mensch mit Sitzung) entscheidet, kann aber keinen Vorschlag anlegen oder umschreiben.
 * Was welche Rolle überhaupt anfassen darf, steht in drizzle/0010_agent_rechte.sql.
 */
export const agent = pgSchema('agent')

export const proposalKindEnum = agent.enum('proposal_kind', PROPOSAL_KINDS)
export const proposalStatusEnum = agent.enum('proposal_status', PROPOSAL_STATUSES)
export const outcomeEnum = agent.enum('outcome', OUTCOMES)

/** Jede Zeile trägt den Zugang und die Person, die die Datenbank selbst dazu ermittelt hat. Niemand schreibt unter fremdem Namen. */
const isSelf = sql`(access_id, agent_label, user_id, user_name) = (select access_id, label, user_id, name from app.agent_person())`
/** Zeitpunkte setzt die Datenbank. now() ist innerhalb einer Transaktion immer derselbe Wert, deshalb genügt der Vergleich. */
const isCreatedNow = sql`created_at = now()`

/** Ein Zugang gehört genau einer Person und kann nie mehr als sie. Gespeichert ist nur der Hashwert des Schlüssels. */
export const agentAccess = agent.table(
  'access',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
    label: varchar({ length: 40 }).notNull(),
    /** SHA-256 des Schlüssels. Die Anwendung darf diese Spalte schreiben, aber nicht lesen. */
    keyHash: char('key_hash', { length: 64 }).notNull().unique(),
    /** Die letzten vier Zeichen, damit sich Zugänge auseinanderhalten lassen */
    keyHint: varchar('key_hint', { length: 4 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  table => [
    index('access_user_idx').on(table.userId),
    check('access_hash_is_sha256', sql`key_hash ~ '^[0-9a-f]{64}$'`),
    check('access_expires_within_90_days', sql`expires_at > created_at and expires_at <= created_at + interval '91 days'`),
    pgPolicy('access_read', { for: 'select', to: appRole, using: sql`user_id = (select app.user_id()) or ${isAdmin}` }),
    pgPolicy('access_create', { for: 'insert', to: appRole, withCheck: sql`(select app.role()) in ('bearbeiter', 'admin') and user_id = (select app.user_id()) and revoked_at is null and ${isCreatedNow}` }),
    // Widerrufen geht nur in eine Richtung: Was widerrufen ist, trifft die Regel nicht mehr.
    pgPolicy('access_revoke', { for: 'update', to: appRole, using: sql`(user_id = (select app.user_id()) or ${isAdmin}) and revoked_at is null`, withCheck: sql`revoked_at is not null` }),
    // Nur für app.agent_person(): Auch der Eigentümer sieht von allen Zugängen nur den, dessen Hashwert genannt ist.
    pgPolicy('access_verify', { for: 'select', to: ownerRole, using: sql`key_hash = nullif(current_setting('app.agent_key', true), '')` }),
  ],
)

/** Ein Vorschlag wartet, bis ein Mensch entscheidet. Danach ändert er sich nicht mehr. */
export const proposal = agent.table(
  'proposal',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    accessId: integer('access_id').notNull(),
    agentLabel: varchar('agent_label', { length: 40 }).notNull(),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    workgroupId: integer('workgroup_id').notNull().references(() => workgroup.id),
    kind: proposalKindEnum().notNull(),
    /** Bei einem neuen Entwurf leer, bis er übernommen ist */
    partId: integer('part_id'),
    /** Auf welcher Version des Bauteils der Vorschlag beruht. Passt sie nicht mehr, lässt er sich nicht übernehmen. */
    partVersion: integer('part_version'),
    /** Beide Stände so, wie sie im Formular stünden. Übernommen wird „after“ durch dieselbe Prüfung wie ein Formular. */
    before: jsonb().$type<FormValues>(),
    after: jsonb().$type<FormValues>(),
    reason: varchar({ length: 500 }).notNull(),
    status: proposalStatusEnum().notNull().default('offen'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedBy: text('decided_by'),
    decidedName: text('decided_name'),
    decisionComment: varchar('decision_comment', { length: 300 }),
  },
  table => [
    foreignKey({ name: 'proposal_part_fk', columns: [table.partId, table.workgroupId], foreignColumns: [part.id, part.workgroupId] }).onDelete('cascade'),
    index('proposal_status_idx').on(table.status, table.workgroupId),
    // Kommt dieselbe Bitte zweimal, etwa nach einer verlorenen Antwort, entsteht kein zweiter Vorschlag.
    uniqueIndex('proposal_open_once').on(table.userId, table.kind, sql`coalesce(part_id, 0)`, sql`coalesce(part_version, 0)`, sql`md5(coalesce(after::text, ''))`).where(sql`status = 'offen'`),
    check('proposal_target', sql`(kind = 'anlegen') = (part_version is null) and (kind = 'anlegen' or part_id is not null)`),
    check('proposal_content', sql`(before is not null) = (kind = 'aendern') and (after is not null) = (kind <> 'einreichen')`),
    check('proposal_decision', sql`(status = 'offen') = (decided_at is null) and (status = 'offen') = (decided_by is null) and (status = 'offen') = (decided_name is null)`),
    pgPolicy('proposal_read', { for: 'select', to: appRole, using: sql`(${isOwnGroup}) or ${isAdmin}` }),
    pgPolicy('proposal_read_own', { for: 'select', to: agentRole, using: sql`user_id = (select app.user_id())` }),
    pgPolicy('proposal_create', { for: 'insert', to: agentRole, withCheck: sql`((${isOwnGroup}) or ${isAdmin}) and ${isSelf} and status = 'offen' and ${isCreatedNow}` }),
    pgPolicy('proposal_decide', {
      for: 'update',
      to: appRole,
      using: sql`((${isOwnGroup}) or ${isAdmin}) and status = 'offen'`,
      withCheck: sql`((${isOwnGroup}) or ${isAdmin}) and status <> 'offen' and decided_at = now() and decided_by = (select app.user_id()) and decided_name = (select name from katalog.member where user_id = (select app.user_id()))`,
    }),
  ],
)

/** Protokoll der Werkzeugaufrufe. Der Anschluss ergänzt nur, die Oberfläche liest nur. Ändern und löschen darf keine von beiden. */
export const agentLog = agent.table(
  'log',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    accessId: integer('access_id').notNull(),
    agentLabel: varchar('agent_label', { length: 40 }).notNull(),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    tool: varchar({ length: 60 }).notNull(),
    outcome: outcomeEnum().notNull(),
    summary: varchar({ length: 400 }).notNull(),
    proposalId: integer('proposal_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    index('log_access_time_idx').on(table.accessId, table.createdAt),
    index('log_user_idx').on(table.userId),
    pgPolicy('log_read', { for: 'select', to: appRole, using: sql`user_id = (select app.user_id()) or ${isAdmin}` }),
    pgPolicy('log_read_own', { for: 'select', to: agentRole, using: sql`access_id = (select app.agent_id())` }),
    pgPolicy('log_append', { for: 'insert', to: agentRole, withCheck: sql`${isSelf} and ${isCreatedNow}` }),
  ],
)
