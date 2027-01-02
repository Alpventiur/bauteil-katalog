import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { withAccess } from '../src/db/access.ts'
import { part } from '../src/db/schema.ts'
import { GUEST } from '../src/lib/roles.ts'

/**
 * Prüft die Trennung direkt an der Datenbank, ohne die Anwendung. Die Abfragen haben absichtlich keinen Filter:
 * So sähe es aus, wenn ihn jemand im Code vergisst. Verbunden wird mit derselben Rolle, die auch die Anwendung benutzt.
 */
const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('Bitte mit „npm run test:db“ starten')

const pool = new pg.Pool({ connectionString, max: 2 })
let optik = 0
let elektronik = 0

type Context = { role: string; user: string; group?: number }
const editorOf = (group: number): Context => ({ role: 'bearbeiter', user: group === optik ? 'konto-optik' : 'konto-elektronik', group })
const admin: Context = { role: 'admin', user: 'konto-admin' }
const guest: Context = { role: 'gast', user: '' }

/** Führt etwas in einer Transaktion aus und macht am Ende alles rückgängig, damit sich die Prüfungen nicht gegenseitig stören. */
async function as<T>(context: Context | null, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('begin')
    if (context) {
      await client.query(`select set_config('app.role', $1, true), set_config('app.user_id', $2, true), set_config('app.workgroup_id', $3, true)`, [context.role, context.user, context.group?.toString() ?? ''])
    }
    return await work(client)
  } finally {
    await client.query('rollback')
    client.release()
  }
}

const FORBIDDEN = { code: '42501' }
const newPart = `insert into katalog.part (workgroup_id, manufacturer_id, category, article_number, name, status, price_cents, temperature_min, temperature_max)
  values ($1, 1, 'linse', 'TEST-1', 'Testlinse', $2, 100, 0, 50) returning id`

before(async () => {
  const { rows } = await as(guest, client => client.query<{ id: number; name: string }>('select id, name from katalog.workgroup'))
  optik = rows.find(row => row.name === 'Optik')?.id ?? 0
  elektronik = rows.find(row => row.name === 'Elektronik')?.id ?? 0
  assert.ok(optik && elektronik)
})
after(() => pool.end())

test('Die App-Rolle ist weder Superuser noch Eigentümer, und jede Tabelle erzwingt ihre Regeln', async () => {
  const role = await pool.query('select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user')
  assert.deepEqual(role.rows, [{ current_user: 'katalog_app', rolsuper: false, rolbypassrls: false }])
  const tables = await pool.query(`select relname, relrowsecurity and relforcerowsecurity as forced, pg_get_userbyid(relowner) as owner
    from pg_class where relnamespace = 'katalog'::regnamespace and relkind = 'r' order by relname`)
  assert.deepEqual(tables.rows, ['manufacturer', 'member', 'part', 'part_event', 'workgroup'].map(relname => ({ relname, forced: true, owner: 'katalog_owner' })))
})

test('Ohne gesetzte Rolle kommt gar nichts zurück, und nichts hinein', async () => {
  for (const table of ['part', 'part_event', 'member', 'workgroup', 'manufacturer']) {
    assert.equal((await as(null, client => client.query(`select * from katalog.${table}`))).rowCount, 0, table)
  }
  await assert.rejects(as(null, client => client.query(newPart, [optik, 'entwurf'])), FORBIDDEN)
})

test('Ein Gast sieht nur Freigegebenes und keinen Verlauf', async () => {
  const { rows } = await as(guest, client => client.query('select status, count(*)::int from katalog.part group by status'))
  assert.deepEqual(rows, [{ status: 'freigegeben', count: 48 }])
  assert.equal((await as(guest, client => client.query('select * from katalog.part_event'))).rowCount, 0)
  await assert.rejects(as(guest, client => client.query(newPart, [optik, 'entwurf'])), FORBIDDEN)
})

for (const [own, other] of [['Optik', 'Elektronik'], ['Elektronik', 'Optik']] as const) {
  const groups = () => (own === 'Optik' ? { mine: optik, theirs: elektronik } : { mine: elektronik, theirs: optik })

  test(`${own} liest nichts Internes von ${other}, auch ohne Filter in der Abfrage`, async () => {
    const { mine, theirs } = groups()
    const { rows } = await as(editorOf(mine), client => client.query<{ workgroup_id: number; status: string; count: number }>('select workgroup_id, status, count(*)::int from katalog.part group by 1, 2'))
    assert.deepEqual(rows.filter(row => row.workgroup_id === theirs), [{ workgroup_id: theirs, status: 'freigegeben', count: 24 }])
    assert.equal(rows.filter(row => row.workgroup_id === mine).reduce((sum, row) => sum + row.count, 0), 30)

    const events = await as(editorOf(mine), client => client.query('select distinct workgroup_id from katalog.part_event'))
    assert.deepEqual(events.rows, [{ workgroup_id: mine }])
    const members = await as(editorOf(mine), client => client.query('select workgroup_id from katalog.member'))
    assert.deepEqual(members.rows, [{ workgroup_id: mine }])
  })

  test(`${own} ändert und löscht nichts von ${other}`, async () => {
    const { mine, theirs } = groups()
    // Vergessenes WHERE: Es trifft genau die 30 eigenen Bauteile.
    assert.equal((await as(editorOf(mine), client => client.query(`update katalog.part set name = 'überschrieben', status = 'entwurf'`))).rowCount, 30)
    // Dasselbe beim Löschen: Es trifft nur die 4 eigenen Entwürfe. Eingereichtes und Freigegebenes bleibt stehen.
    assert.equal((await as(editorOf(mine), client => client.query('delete from katalog.part'))).rowCount, 4)

    // Gezielt auf ein fremdes, freigegebenes Bauteil. Lesen geht, ändern und löschen nicht.
    const target = (await as(admin, client => client.query<{ id: number }>(`select id from katalog.part where workgroup_id = $1 and status = 'freigegeben' limit 1`, [theirs]))).rows[0]?.id
    assert.equal((await as(editorOf(mine), client => client.query('select id from katalog.part where id = $1', [target]))).rowCount, 1)
    assert.equal((await as(editorOf(mine), client => client.query(`update katalog.part set name = 'x', status = 'entwurf' where id = $1`, [target]))).rowCount, 0)
    assert.equal((await as(editorOf(mine), client => client.query('delete from katalog.part where id = $1', [target]))).rowCount, 0)
  })

  test(`${own} kann ${other} nichts unterschieben`, async () => {
    const { mine, theirs } = groups()
    await assert.rejects(as(editorOf(mine), client => client.query(newPart, [theirs, 'entwurf'])), FORBIDDEN)
    await assert.rejects(as(editorOf(mine), client => client.query(`update katalog.part set workgroup_id = $1 where workgroup_id = $2 and status = 'entwurf'`, [theirs, mine])), FORBIDDEN)
    const target = (await as(admin, client => client.query<{ id: number }>('select id from katalog.part where workgroup_id = $1 limit 1', [theirs]))).rows[0]?.id
    const event = `insert into katalog.part_event (part_id, workgroup_id, kind, actor_id, actor_name) values ($1, $2, $3, $4, $5)`
    const { user } = editorOf(mine)
    const name = mine === optik ? 'Ines Brandt' : 'Jonas Keller'
    await assert.rejects(as(editorOf(mine), client => client.query(event, [target, theirs, 'geaendert', user, name])), FORBIDDEN)
    // Mit der eigenen Gruppe passt der Eintrag nicht zum fremden Bauteil, das fängt der Fremdschlüssel ab.
    await assert.rejects(as(editorOf(mine), client => client.query(event, [target, mine, 'geaendert', user, name])), { code: '23503' })
    // Im eigenen Verlauf steht jeder mit eigenem Konto und dem Namen aus der Mitgliederliste, niemand unter fremdem Namen.
    const own = (await as(editorOf(mine), client => client.query<{ id: number }>('select id from katalog.part where workgroup_id = $1 limit 1', [mine]))).rows[0]?.id
    assert.equal((await as(editorOf(mine), client => client.query(event, [own, mine, 'geaendert', user, name]))).rowCount, 1)
    await assert.rejects(as(editorOf(mine), client => client.query(event, [own, mine, 'geaendert', 'konto-admin', 'Ada Lindner'])), FORBIDDEN)
    await assert.rejects(as(editorOf(mine), client => client.query(event, [own, mine, 'geaendert', user, 'Ada Lindner'])), FORBIDDEN)
    // Und eine Freigabe trägt nur ein Admin ein.
    await assert.rejects(as(editorOf(mine), client => client.query(event, [own, mine, 'freigegeben', user, name])), FORBIDDEN)
    assert.equal((await as(admin, client => client.query(event, [own, mine, 'freigegeben', 'konto-admin', 'Ada Lindner']))).rowCount, 1)
  })
}

test('Bearbeiter legen an und reichen ein, aber nur ein Admin gibt frei', async () => {
  assert.equal((await as(editorOf(optik), client => client.query(newPart, [optik, 'entwurf']))).rowCount, 1)
  await assert.rejects(as(editorOf(optik), client => client.query(newPart, [optik, 'freigegeben'])), FORBIDDEN)
  const release = `update katalog.part set status = 'freigegeben' where status = 'eingereicht'`
  await assert.rejects(as(editorOf(optik), client => client.query(release)), FORBIDDEN)
  // Freigegebenes ändert ein Bearbeiter nur, indem er es aus dem Katalog nimmt. Was Gäste sehen, hat deshalb immer ein Admin so freigegeben.
  await assert.rejects(as(editorOf(optik), client => client.query(`update katalog.part set price_cents = 1 where status = 'freigegeben'`)), FORBIDDEN)
  assert.equal((await as(admin, client => client.query(release))).rowCount, 4)
})

test('Rollen vergibt nur ein Admin, und nie an sich selbst', async () => {
  const promote = `update katalog.member set role = 'admin', workgroup_id = null where user_id = $1`
  await assert.rejects(as(editorOf(optik), client => client.query(promote, ['konto-optik'])), FORBIDDEN)
  // Auch wer sich als Admin ausgibt, ohne es in der Mitgliederliste zu sein, kommt nicht durch.
  await assert.rejects(as({ role: 'admin', user: 'konto-optik' }, client => client.query(promote, ['konto-neu'])), FORBIDDEN)
  assert.equal((await as(admin, client => client.query(promote, ['konto-optik']))).rowCount, 1)
  assert.equal((await as(admin, client => client.query(`update katalog.member set role = 'gast' where user_id = 'konto-admin'`))).rowCount, 0)
})

test('Zwei Admins stufen sich nicht gleichzeitig gegenseitig herab, einer bleibt immer übrig', async () => {
  const context = `select set_config('app.role', 'admin', true), set_config('app.user_id', $1, true), set_config('app.workgroup_id', '', true)`
  const setRole = 'update katalog.member set role = $2, workgroup_id = null where user_id = $1'
  // Anders als sonst wird hier festgeschrieben: Nur so begegnen sich zwei Transaktionen. Am Ende ist alles wie vorher.
  const ada = await pool.connect()
  const tom = await pool.connect()
  try {
    await ada.query('begin')
    await ada.query(context, ['konto-admin'])
    await ada.query(setRole, ['konto-neu', 'admin'])
    await ada.query('commit')

    // Beide gelten als Admin, so hat es die Anwendung vor ihrer Transaktion gelesen. Ada ist einen Schritt schneller.
    await ada.query('begin')
    await ada.query(context, ['konto-admin'])
    await ada.query(setRole, ['konto-neu', 'gast'])
    await tom.query('begin')
    await tom.query(context, ['konto-neu'])
    // Sofort zuhören: Auf einem schnellen Rechner kommt die Ablehnung schon an, bevor Adas Festschreiben hier zurückkehrt.
    const late = assert.rejects(tom.query(setRole, ['konto-admin', 'gast']), FORBIDDEN)
    // Toms Änderung muss jetzt auf Ada warten. Erst wenn sie wirklich wartet (oder nach zwei Sekunden), schreibt Ada fest.
    const waiting = () => ada.query<{ count: number }>(`select count(*)::int from pg_locks where locktype = 'advisory' and not granted`)
    for (let i = 0; i < 200 && (await waiting()).rows[0]?.count !== 1; i++) await new Promise(done => setTimeout(done, 10))
    await ada.query('commit')
    await late
  } finally {
    await tom.query('rollback')
    ada.release()
    tom.release()
  }
  const admins = await as(admin, client => client.query(`select user_id from katalog.member where role = 'admin'`))
  assert.deepEqual(admins.rows, [{ user_id: 'konto-admin' }])
})

test('Die App-Rolle kommt weder an Passwörter noch an den Schalter für die Regeln', async () => {
  await assert.rejects(as(admin, client => client.query('select password from auth.account')), FORBIDDEN)
  await assert.rejects(as(admin, client => client.query('alter table katalog.part disable row level security')), FORBIDDEN)
  await assert.rejects(as(admin, client => client.query('set role katalog_owner')), FORBIDDEN)
  await assert.rejects(as(admin, client => client.query('delete from katalog.part_event')), FORBIDDEN)
})

test('Die Rolle der Anmeldung sieht Konten und Sitzungen, aber nichts vom Katalog', async () => {
  const login = new pg.Pool({ connectionString: process.env.DATABASE_AUTH_URL, max: 1 })
  try {
    assert.deepEqual((await login.query('select current_user, (select count(*)::int from auth."user") as accounts')).rows, [{ current_user: 'katalog_auth', accounts: 4 }])
    for (const table of ['part', 'part_event', 'member', 'workgroup', 'manufacturer']) {
      await assert.rejects(login.query(`select * from katalog.${table}`), FORBIDDEN, table)
    }
    await assert.rejects(login.query('select app.role()'), FORBIDDEN)
  } finally {
    await login.end()
  }
})

test('Ein neues Konto ist immer Gast, und die Anmeldung kann daran nichts ändern', async () => {
  const login = new pg.Pool({ connectionString: process.env.DATABASE_AUTH_URL, max: 1 })
  const find = (client: pg.PoolClient) => client.query(`select role, workgroup_id, name from katalog.member where user_id = 'test-neu'`)
  try {
    await login.query(`insert into auth."user" (id, name, email) values ('test-neu', 'Neue Person', 'neue.person@einrichtung.example')`)
    assert.deepEqual((await as(admin, find)).rows, [{ role: 'gast', workgroup_id: null, name: 'Neue Person' }])
    await assert.rejects(login.query(`update katalog.member set role = 'admin', workgroup_id = null where user_id = 'test-neu'`), FORBIDDEN)
    await assert.rejects(login.query('select katalog.join_as_guest()'), FORBIDDEN)
  } finally {
    await login.query(`delete from auth."user" where id = 'test-neu'`)
    await login.end()
  }
  assert.equal((await as(admin, find)).rowCount, 0)
})

test('withAccess setzt die Rolle nur für die eigene Transaktion', async () => {
  const single = new pg.Pool({ connectionString, max: 1 })
  try {
    const db = drizzle({ client: single })
    assert.equal((await withAccess(db, { role: 'admin', userId: 'konto-admin', name: 'Ada', workgroupId: null, workgroup: null }, tx => tx.select().from(part))).length, 60)
    // Dieselbe Verbindung, aber ohne Rolle
    assert.equal((await db.select().from(part)).length, 0)
    assert.equal((await withAccess(db, GUEST, tx => tx.select().from(part))).length, 48)
  } finally {
    await single.end()
  }
})
