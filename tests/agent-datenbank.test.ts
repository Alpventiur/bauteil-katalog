import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { after, before, test } from 'node:test'
import pg from 'pg'

/**
 * Prüft direkt an der Datenbank, was ein Agent darf, ohne Anwendung und ohne MCP dazwischen.
 * Verbunden wird als katalog_agent, also mit genau dem Zugang, den der MCP-Anschluss benutzt. Die Annahme ist jedes Mal die schlechteste:
 * Jemand kann über diese Verbindung beliebiges SQL ausführen und gibt sich als Admin aus.
 */
const { DATABASE_URL, DATABASE_AGENT_URL } = process.env
if (!DATABASE_URL || !DATABASE_AGENT_URL) throw new Error('Bitte mit „npm run test:db“ starten')

const appPool = new pg.Pool({ connectionString: DATABASE_URL, max: 2 })
const agentPool = new pg.Pool({ connectionString: DATABASE_AGENT_URL, max: 2 })

const DENIED = { code: '42501' }
const PEOPLE = {
  ines: { role: 'bearbeiter', user: 'konto-optik', name: 'Ines Brandt' },
  jonas: { role: 'bearbeiter', user: 'konto-elektronik', name: 'Jonas Keller' },
  ada: { role: 'admin', user: 'konto-admin', name: 'Ada Lindner' },
  tom: { role: 'gast', user: 'konto-neu', name: 'Tom Weiss' },
} as const
type PersonKey = keyof typeof PEOPLE
const groups = { ines: 0, jonas: 0 }

interface AgentKey {
  id: number
  hash: string
  person: PersonKey
}

/** Eine Transaktion, die am Ende zurückgenommen wird, außer sie soll bleiben. Nur was festgeschrieben ist, sieht auch die andere Verbindung. */
async function run<T>(pool: pg.Pool, settings: Record<string, string>, work: (client: pg.PoolClient) => Promise<T>, keep = false): Promise<T> {
  const client = await pool.connect()
  let done = false
  try {
    await client.query('begin')
    for (const [name, value] of Object.entries(settings)) await client.query('select set_config($1, $2, true)', [name, value])
    const result = await work(client)
    if (keep) await client.query('commit')
    done = keep
    return result
  } finally {
    if (!done) await client.query('rollback')
    client.release()
  }
}

/** Ein Mensch in der Oberfläche */
const human = (person: PersonKey) => ({
  'app.role': PEOPLE[person].role,
  'app.user_id': PEOPLE[person].user,
  'app.workgroup_id': person === 'ines' || person === 'jonas' ? String(groups[person]) : '',
})
const asHuman = <T>(person: PersonKey, work: (client: pg.PoolClient) => Promise<T>, keep = false) => run(appPool, human(person), work, keep)

/** Ein Agent. Er behauptet zusätzlich immer, Ada und Admin zu sein. Das darf nie etwas ändern. */
const asAgent = <T>(key: Pick<AgentKey, 'hash'> | null, work: (client: pg.PoolClient) => Promise<T>, keep = false) =>
  run(agentPool, { ...human('ada'), ...(key ? { 'app.agent_key': key.hash } : {}) }, work, keep)

const createAccess = (person: PersonKey, label: string, lifetime = '30 days'): Promise<AgentKey> =>
  asHuman(person, async client => {
    const hash = createHash('sha256').update(randomBytes(32)).digest('hex')
    const { rows } = await client.query<{ id: number }>('insert into agent.access (user_id, label, key_hash, key_hint, expires_at) values ($1, $2, $3, $4, now() + $5::interval) returning id', [PEOPLE[person].user, label, hash, 'test', lifetime])
    return { id: rows[0]?.id ?? 0, hash, person }
  }, true)

const INSERT_PROPOSAL = `insert into agent.proposal (access_id, agent_label, user_id, user_name, workgroup_id, kind, part_id, part_version, before, after, reason, status, decided_by, decided_name, decided_at)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) returning id`
/** Ein stimmiger Vorschlag zum Einreichen. Einzelne Angaben lassen sich überschreiben, um zu sehen, was die Datenbank abweist. */
const propose = (client: pg.PoolClient, key: AgentKey, label: string, change: Record<string, unknown> = {}) => {
  const { user, name } = PEOPLE[key.person]
  const row: Record<string, unknown> = { access: key.id, label, user, name, group: groups.ines, kind: 'einreichen', part: null, version: 1, before: null, after: null, reason: 'Prüfung', status: 'offen', by: null, byName: null, at: null, ...change }
  return client.query<{ id: number }>(INSERT_PROPOSAL, ['access', 'label', 'user', 'name', 'group', 'kind', 'part', 'version', 'before', 'after', 'reason', 'status', 'by', 'byName', 'at'].map(field => row[field]))
}
const DECIDE = `update agent.proposal set status = $2, decided_at = now(), decided_by = $3, decided_name = $4 where id = $1`
const decide = (client: pg.PoolClient, id: number, status: string, person: PersonKey) => client.query(DECIDE, [id, status, PEOPLE[person].user, PEOPLE[person].name])

let ines: AgentKey
let ada: AgentKey
let draft = 0
let released = 0
let foreignDraft = 0

before(async () => {
  const { rows } = await run(appPool, { 'app.role': 'gast' }, client => client.query<{ id: number; name: string }>('select id, name from katalog.workgroup'))
  groups.ines = rows.find(row => row.name === 'Optik')?.id ?? 0
  groups.jonas = rows.find(row => row.name === 'Elektronik')?.id ?? 0
  const find = async (group: number, status: string) =>
    (await asHuman('ada', client => client.query<{ id: number }>('select id from katalog.part where workgroup_id = $1 and status = $2 order by id limit 1', [group, status]))).rows[0]?.id ?? 0
  draft = await find(groups.ines, 'entwurf')
  released = await find(groups.ines, 'freigegeben')
  foreignDraft = await find(groups.jonas, 'entwurf')
  ines = await createAccess('ines', 'Agent Ines')
  ada = await createAccess('ada', 'Agent Ada')
  assert.ok(draft && released && foreignDraft && ines.id && ada.id)
})
after(async () => {
  await appPool.end()
  await agentPool.end()
})

test('Die Agent-Rolle ist weder Superuser noch Eigentümer, und auch ihre Tabellen erzwingen ihre Regeln', async () => {
  const role = await agentPool.query('select session_user, rolsuper, rolbypassrls from pg_roles where rolname = session_user')
  assert.deepEqual(role.rows, [{ session_user: 'katalog_agent', rolsuper: false, rolbypassrls: false }])
  const tables = await agentPool.query(`select relname, relrowsecurity and relforcerowsecurity as forced, pg_get_userbyid(relowner) as owner
    from pg_class where relnamespace = 'agent'::regnamespace and relkind = 'r' order by relname`)
  assert.deepEqual(tables.rows, ['access', 'log', 'proposal'].map(relname => ({ relname, forced: true, owner: 'katalog_owner' })))
})

test('Freigeben verweigert die Datenbank dem Agenten, auch mit dem Zugang der Admin und mit beliebigem SQL', async () => {
  for (const key of [ines, ada]) {
    for (const sql of [
      `update katalog.part set status = 'freigegeben' where status = 'eingereicht'`,
      `update katalog.part set status = 'freigegeben', released_at = now() where id = ${draft}`,
      `update katalog.part set price_cents = 1`,
      `delete from katalog.part`,
      `insert into katalog.part (workgroup_id, manufacturer_id, category, article_number, name, status, price_cents, temperature_min, temperature_max) values (${groups.ines}, 1, 'linse', 'AGENT-1', 'Agentenlinse', 'freigegeben', 1, 0, 1)`,
      `insert into katalog.part_event (part_id, workgroup_id, kind, actor_id, actor_name) values (${draft}, ${groups.ines}, 'freigegeben', 'konto-admin', 'Ada Lindner')`,
      `update katalog.member set role = 'admin'`,
    ]) await assert.rejects(asAgent(key, client => client.query(sql)), DENIED, sql)
  }
  // Es liegt an der Rolle der Verbindung, nicht an einer Einstellung: Umsteigen auf eine andere Rolle geht ebenso wenig.
  for (const role of ['katalog_app', 'katalog_owner', 'postgres']) await assert.rejects(asAgent(ada, client => client.query(`set role ${role}`)), DENIED, role)
})

test('Selbst mit versehentlich erteilten Rechten käme keine Änderung durch: Zum Schreiben gibt es für Agenten keine Regel', async () => {
  const { rows } = await agentPool.query(`select tablename, policyname, cmd from pg_policies where schemaname in ('katalog', 'agent') and 'katalog_agent' = any(roles) order by 1, 2`)
  assert.deepEqual(rows.filter(({ cmd }) => cmd !== 'SELECT').map(({ tablename, cmd }) => `${cmd} ${tablename}`), ['INSERT log', 'INSERT proposal'])
})

test('Ein Agent sieht genau, was seine Person sieht. Was er über sich behauptet, zählt nicht', async () => {
  const count = `select workgroup_id, status::text, count(*)::int from katalog.part group by 1, 2 order by 1, 2`
  for (const [key, person] of [[ines, 'ines'], [ada, 'ada']] as const) {
    assert.deepEqual((await asAgent(key, client => client.query(count))).rows, (await asHuman(person, client => client.query(count))).rows)
  }
  const identity = await asAgent(ines, client => client.query('select app.role(), app.user_id(), app.workgroup_id()'))
  assert.deepEqual(identity.rows, [{ role: 'bearbeiter', user_id: 'konto-optik', workgroup_id: groups.ines }])
  assert.equal((await asAgent(ines, client => client.query('select id from katalog.part where id = $1', [foreignDraft]))).rowCount, 0)
  // An Verlauf, Mitglieder, Konten und Zugänge kommt er gar nicht heran.
  for (const table of ['katalog.part_event', 'katalog.member', 'agent.access', 'auth."user"']) await assert.rejects(asAgent(ada, client => client.query(`select * from ${table}`)), DENIED, table)
})

test('Ohne gültigen Zugang kommt nichts: kein Schlüssel, falscher, abgelaufener und widerrufener', async () => {
  const visible = async (key: Pick<AgentKey, 'hash'> | null) => (await asAgent(key, client => client.query('select id from katalog.part'))).rowCount
  assert.equal(await visible(null), 0)
  assert.equal(await visible({ hash: 'f'.repeat(64) }), 0)

  const short = await createAccess('ines', 'Kurz', '400 milliseconds')
  assert.notEqual(await visible(short), 0)
  await new Promise(done => setTimeout(done, 600))
  assert.equal(await visible(short), 0)

  const revoked = await createAccess('ines', 'Widerrufen')
  assert.notEqual(await visible(revoked), 0)
  const revoke = `update agent.access set revoked_at = now() where id = $1`
  // Jonas kann den Zugang von Ines nicht widerrufen, Ines schon. Zurücknehmen lässt sich das nicht.
  assert.equal((await asHuman('jonas', client => client.query(revoke, [revoked.id]))).rowCount, 0)
  assert.equal((await asHuman('ines', client => client.query(revoke, [revoked.id]), true)).rowCount, 1)
  assert.equal(await visible(revoked), 0)
  assert.equal((await asHuman('ines', client => client.query('update agent.access set revoked_at = null where id = $1', [revoked.id]))).rowCount, 0)
  await assert.rejects(asAgent(revoked, client => propose(client, revoked, 'Widerrufen', { part: draft })), DENIED)
})

test('Verliert die Person ihre Rolle, verliert sie der Agent im selben Augenblick', async () => {
  const setRole = (role: string, group: number | null) => asHuman('ada', client => client.query('update katalog.member set role = $1, workgroup_id = $2 where user_id = $3', [role, group, 'konto-optik']), true)
  const statuses = async () => (await asAgent(ines, client => client.query<{ status: string }>('select distinct status::text from katalog.part order by 1'))).rows.map(({ status }) => status)
  assert.deepEqual(await statuses(), ['eingereicht', 'entwurf', 'freigegeben'])
  await setRole('gast', null)
  try {
    assert.deepEqual(await statuses(), ['freigegeben'])
    await assert.rejects(asAgent(ines, client => propose(client, ines, 'Agent Ines', { part: draft })), DENIED)
  } finally {
    await setRole('bearbeiter', groups.ines)
  }
})

test('Zugänge legt jeder nur für sich an, Gäste gar nicht, und den Hashwert liest niemand zurück', async () => {
  const create = (client: pg.PoolClient, user: string) =>
    client.query(`insert into agent.access (user_id, label, key_hash, key_hint, expires_at) values ($1, 'x', $2, 'test', now() + interval '1 day')`, [user, createHash('sha256').update(user).digest('hex')])
  await assert.rejects(asHuman('ines', client => create(client, 'konto-admin')), DENIED)
  await assert.rejects(asHuman('tom', client => create(client, 'konto-neu')), DENIED)
  await assert.rejects(asHuman('ada', client => client.query('select key_hash from agent.access')), DENIED)
  await assert.rejects(asHuman('ada', client => client.query(`update agent.access set key_hash = $1`, ['0'.repeat(64)])), DENIED)
  // Länger als 90 Tage gilt kein Zugang, und im Klartext lässt sich ein Schlüssel gar nicht erst ablegen.
  await assert.rejects(createAccess('ines', 'Ewig', '10 years'), { code: '23514' })
  await assert.rejects(asHuman('ines', client => client.query(`insert into agent.access (user_id, label, key_hash, key_hint, expires_at) values ('konto-optik', 'x', 'katalog_klartext', 'text', now() + interval '1 day')`)), { code: '23514' })
  // Ines sieht nur ihre eigenen Zugänge, Ada alle.
  const owners = async (person: PersonKey) => (await asHuman(person, client => client.query<{ user_id: string }>('select distinct user_id from agent.access order by 1'))).rows.map(row => row.user_id)
  assert.deepEqual(await owners('ines'), ['konto-optik'])
  assert.deepEqual(await owners('ada'), ['konto-admin', 'konto-optik'])
})

test('Ein Agent schlägt nur unter eigenem Namen, nur in der eigenen Gruppe und nur als offen vor', async () => {
  const attempt = (change: Record<string, unknown>) => asAgent(ines, client => propose(client, ines, 'Agent Ines', { part: draft, ...change }))
  assert.equal((await attempt({})).rowCount, 1)
  await assert.rejects(attempt({ group: groups.jonas, part: foreignDraft }), DENIED)
  await assert.rejects(attempt({ user: 'konto-admin', name: 'Ada Lindner' }), DENIED)
  await assert.rejects(attempt({ access: ada.id }), DENIED)
  await assert.rejects(attempt({ label: 'Jemand anders' }), DENIED)
  // Gleich als entschieden eintragen geht auch nicht.
  await assert.rejects(attempt({ status: 'uebernommen', by: 'konto-admin', byName: 'Ada Lindner', at: new Date() }), DENIED)
  // Mit der eigenen Gruppe passt der Vorschlag nicht zum fremden Bauteil, das fängt der Fremdschlüssel ab.
  await assert.rejects(attempt({ part: foreignDraft }), { code: '23503' })
})

test('Entscheiden kann nur ein Mensch: nicht der Agent, nicht die andere Gruppe, nicht unter fremdem Namen und nur einmal', async () => {
  const { id = 0 } = (await asAgent(ines, client => propose(client, ines, 'Agent Ines', { part: draft }), true)).rows[0] ?? {}
  await assert.rejects(asAgent(ines, client => decide(client, id, 'uebernommen', 'ines')), DENIED)
  await assert.rejects(asAgent(ada, client => decide(client, id, 'uebernommen', 'ada')), DENIED)
  assert.equal((await asHuman('jonas', client => decide(client, id, 'uebernommen', 'jonas'))).rowCount, 0)
  assert.equal((await asHuman('tom', client => decide(client, id, 'uebernommen', 'tom'))).rowCount, 0)
  await assert.rejects(asHuman('ines', client => decide(client, id, 'uebernommen', 'ada')), DENIED)
  // Was vorgeschlagen ist, schreibt die Oberfläche nicht um, und anlegen kann sie keinen Vorschlag.
  await assert.rejects(asHuman('ines', client => client.query(`update agent.proposal set reason = 'umgeschrieben' where id = $1`, [id])), DENIED)
  await assert.rejects(asHuman('ines', client => propose(client, ines, 'Agent Ines', { part: draft })), DENIED)
  await assert.rejects(asHuman('ada', client => client.query('delete from agent.proposal')), DENIED)

  assert.equal((await asHuman('ines', client => decide(client, id, 'abgelehnt', 'ines'), true)).rowCount, 1)
  assert.equal((await asHuman('ada', client => decide(client, id, 'uebernommen', 'ada'))).rowCount, 0)
})

test('Ein alter Vorschlag geht nicht blind durch, auch nicht an der Anwendung vorbei', async () => {
  const change = { kind: 'aendern', part: draft, before: { price: '1' }, after: { price: '2' } }
  const { id = 0 } = (await asAgent(ines, client => propose(client, ines, 'Agent Ines', change), true)).rows[0] ?? {}
  // Ein zweiter, gleicher Vorschlag entsteht nicht.
  await assert.rejects(asAgent(ines, client => propose(client, ines, 'Agent Ines', change)), { code: '23505' })
  assert.equal((await asHuman('ines', client => decide(client, id, 'uebernommen', 'ines'))).rowCount, 1)
  await asHuman('ines', async client => {
    await client.query('update katalog.part set version = version + 1 where id = $1', [draft])
    await client.query('savepoint geaendert')
    await assert.rejects(decide(client, id, 'uebernommen', 'ines'), { code: 'KA001' })
    await client.query('rollback to savepoint geaendert')
    await assert.rejects(client.query(`update agent.proposal set status = 'uebernommen', part_id = $2, decided_at = now(), decided_by = 'konto-optik', decided_name = 'Ines Brandt' where id = $1`, [id, released]), DENIED)
    await client.query('rollback to savepoint geaendert')
    // Ablehnen geht immer.
    assert.equal((await decide(client, id, 'abgelehnt', 'ines')).rowCount, 1)
  })
  await asHuman('ines', client => decide(client, id, 'abgelehnt', 'ines'), true)
})

test('Das Protokoll wächst nur: Niemand ändert oder löscht einen Eintrag, niemand schreibt unter fremdem Namen', async () => {
  const append = (client: pg.PoolClient, key: AgentKey, label: string, name: string = PEOPLE[key.person].name) =>
    client.query(`insert into agent.log (access_id, agent_label, user_id, user_name, tool, outcome, summary) values ($1, $2, $3, $4, 'search_parts', 'gelesen', '3 Treffer')`, [key.id, label, PEOPLE[key.person].user, name])
  assert.equal((await asAgent(ines, client => append(client, ines, 'Agent Ines'), true)).rowCount, 1)
  await assert.rejects(asAgent(ines, client => append(client, ines, 'Agent Ines', 'Ada Lindner')), DENIED)
  await assert.rejects(asAgent(ines, client => append(client, ada, 'Agent Ada')), DENIED)
  await assert.rejects(asAgent(ines, client => client.query(`insert into agent.log (access_id, agent_label, user_id, user_name, tool, outcome, summary, created_at) values ($1, 'Agent Ines', 'konto-optik', 'Ines Brandt', 'x', 'gelesen', 'x', now() - interval '1 day')`, [ines.id])), DENIED)
  for (const sql of [`update agent.log set summary = 'nichts passiert'`, 'delete from agent.log', 'truncate agent.log']) {
    await assert.rejects(asAgent(ines, client => client.query(sql)), DENIED, sql)
    await assert.rejects(asHuman('ada', client => client.query(sql)), DENIED, sql)
  }
  await assert.rejects(asHuman('ada', client => client.query(`insert into agent.log (access_id, agent_label, user_id, user_name, tool, outcome, summary) values (1, 'x', 'konto-admin', 'Ada Lindner', 'x', 'gelesen', 'x')`)), DENIED)
  const entries = async (person: PersonKey) => (await asHuman(person, client => client.query('select id from agent.log'))).rowCount
  assert.deepEqual([await entries('ines'), await entries('ada'), await entries('jonas')], [1, 1, 0])
})
