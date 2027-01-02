import { expect, test, type Page } from '@playwright/test'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import type { Proposed, SearchResult } from '../agent/catalog.ts'
import { syncPrices } from '../agent/flows.ts'
import { work } from '../agent/model.ts'
import { BOESE_TEXTE } from './boese-texte.ts'
import { falschesModell } from './falsches-modell.ts'
import { alsAdmin, anmelden, pruefe, verbinden, zugangAnlegen } from './hilfen.ts'

/** Der ganze Weg eines Agenten an der laufenden Anwendung: Zugang, Aufruf über MCP, Vorschlag, Entscheidung eines Menschen, Protokoll. */
const karte = (page: Page, name: string) => page.getByRole('article', { name })
const bauteil = async (nummer: string) => {
  const [zeile] = await alsAdmin<{ id: number; version: number; status: string; price_cents: number; name: string }>('select id, version, status::text, price_cents, name from katalog.part where article_number = $1', [nummer])
  if (!zeile) throw new Error(`${nummer} fehlt`)
  return zeile
}
const erwarteOk = <T>(ergebnis: { ok: true; data: T } | { ok: false; message: string }): T => {
  if (!ergebnis.ok) throw new Error(ergebnis.message)
  return ergebnis.data
}

test('Vom Zugang bis zur Änderung: Der Agent schlägt vor, erst der Mensch ändert', async ({ page, browser }) => {
  await anmelden(page, 'optik')
  const schluessel = await zugangAnlegen(page, 'Preisabgleich')
  await page.reload()
  await expect(page.getByText(schluessel)).toHaveCount(0)
  await expect(page.getByText(`Schlüssel endet auf ${schluessel.slice(-4)}`)).toBeVisible()

  const katalog = await verbinden(page, schluessel)
  const zeilen: string[] = []
  const liste = 'Nummer;Preis\nFI-ND-10;39,90\nFI-BP-940-50;92\nXX-1;5\n'
  expect(await syncPrices(katalog, liste, zeile => zeilen.push(zeile))).toHaveLength(1)
  expect(zeilen).toEqual([expect.stringMatching(/^FI-ND-10: 42,00\s€ → 39,90\s€, Vorschlag \d+$/), expect.stringContaining('Preis stimmt'), 'XX-1: steht nicht im Katalog'])
  // Ein zweiter Lauf legt nichts doppelt an.
  await syncPrices(katalog, 'Nummer;Preis\nFI-ND-10;39,90\n', zeile => zeilen.push(zeile))
  expect(zeilen.at(-1)).toContain('wartet schon')
  expect((await bauteil('FI-ND-10')).price_cents).toBe(4200)

  await page.getByRole('navigation', { name: 'Hauptbereiche' }).getByRole('link', { name: /^Vorschläge/ }).click()
  const vorschlag = karte(page, 'Graufilter 10 Prozent')
  await expect(vorschlag).toContainText('Agent Preisabgleich, Zugang von Ines Brandt')
  await expect(vorschlag.getByText('Vorher: 42,00 €')).toBeVisible()
  await expect(vorschlag.getByText('Nachher: 39,90 €')).toBeVisible()

  // Die andere Gruppe bekommt den Vorschlag nicht zu sehen.
  const kollege = await (await browser.newContext()).newPage()
  await anmelden(kollege, 'elektronik')
  await kollege.goto('/vorschlaege')
  await expect(kollege.getByRole('heading', { level: 1 })).toHaveText('Vorschläge')
  await expect(karte(kollege, 'Graufilter 10 Prozent')).toHaveCount(0)

  await vorschlag.getByRole('button', { name: /^Übernehmen/ }).click()
  await expect(vorschlag).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: 'Übernommen.' })).toHaveCount(1)
  const entschieden = page.getByRole('region', { name: 'Zuletzt entschieden' }).getByRole('listitem').filter({ hasText: 'Graufilter 10 Prozent' })
  await expect(entschieden).toContainText('Übernommen')
  await entschieden.getByRole('link', { name: 'Graufilter 10 Prozent' }).click()
  await expect(page.getByText('39,90 €')).toBeVisible()
  // Im Verlauf steht der Mensch, mit Hinweis auf den Agenten.
  await expect(page.getByRole('complementary').getByText(/Vorschlag \d+ des Agenten Preisabgleich, Zugang von Ines Brandt/)).toBeVisible()

  await page.goto('/agenten')
  const protokoll = page.getByRole('region', { name: 'Protokoll' }).getByRole('listitem')
  await expect(protokoll.filter({ hasText: 'Änderung an FI-ND-10: Preis 42,00 € → 39,90 €' }).first()).toContainText('Preisabgleich, Zugang von Ines Brandt, propose_change')
  await expect(protokoll.filter({ hasText: 'Gesucht nach „XX-1“: 0 Treffer' })).toHaveCount(1)
  await katalog.close()
})

test('Ablehnen: Am Bauteil ändert sich nichts, und der Agent erfährt den Grund', async ({ page }) => {
  await anmelden(page, 'optik')
  const katalog = await verbinden(page, await zugangAnlegen(page, 'Einreicher'))
  const vorher = await bauteil('SP-LA-1064')
  const { proposalId } = erwarteOk(await katalog.call<Proposed>('propose_submission', { partId: vorher.id, reason: 'Alles eingetragen.' }))

  await page.goto('/vorschlaege')
  const vorschlag = karte(page, 'Laserspiegel 1064 nm')
  await expect(vorschlag.getByText('Nachher: Eingereicht')).toBeVisible()
  await vorschlag.getByLabel('Hinweis an den Agenten (freiwillig)').fill('Die Messung fehlt noch.')
  await vorschlag.getByRole('button', { name: /^Ablehnen/ }).click()
  await expect(vorschlag).toHaveCount(0)

  expect(await bauteil('SP-LA-1064')).toEqual(vorher)
  const { proposals } = erwarteOk(await katalog.call<{ proposals: Record<string, unknown>[] }>('list_proposals', {}))
  expect(proposals.find(eintrag => eintrag.proposalId === proposalId)).toMatchObject({ status: 'Abgelehnt', decidedBy: 'Ines Brandt', comment: 'Die Messung fehlt noch.' })
  await katalog.close()
})

test('Veraltet: Hat sich das Bauteil inzwischen geändert, geht der alte Vorschlag nicht mehr durch', async ({ page, browser }) => {
  await anmelden(page, 'elektronik')
  const katalog = await verbinden(page, await zugangAnlegen(page, 'Umbenenner'))
  const { id } = await bauteil('LD-1550-005')
  erwarteOk(await katalog.call('propose_change', { partId: id, changes: { priceEuro: 99 }, reason: 'Günstiger geworden.' }))
  await page.goto('/vorschlaege')
  const vorschlag = karte(page, 'Laserdiode 1550 nm, 5 mW')
  await expect(vorschlag.getByRole('button', { name: /^Übernehmen/ })).toBeVisible()

  // Während die Seite offen ist, ändert jemand anders das Bauteil.
  const admin = await (await browser.newContext()).newPage()
  await anmelden(admin, 'admin')
  await admin.goto(`/bauteil/${id}/bearbeiten`)
  await admin.getByLabel('Preis in Euro').fill('135')
  await admin.getByRole('button', { name: 'Als Entwurf speichern' }).click()
  await expect(admin.getByText('135,00 €')).toBeVisible()

  await vorschlag.getByRole('button', { name: /^Übernehmen/ }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Das Bauteil hat sich seit dem Vorschlag geändert.' })).toHaveCount(1)
  await expect(vorschlag.getByText('Übernehmen geht deshalb nicht mehr.')).toBeVisible()
  await expect(vorschlag.getByRole('button', { name: /^Übernehmen/ })).toHaveCount(0)
  expect((await bauteil('LD-1550-005')).price_cents).toBe(13500)
  await vorschlag.getByRole('button', { name: /^Ablehnen/ }).click()
  await expect(vorschlag).toHaveCount(0)
  await katalog.close()
})

test('Neuer Entwurf: dieselbe Prüfung wie im Formular, und auch bei langsamer Verbindung entsteht er nur einmal', async ({ page }) => {
  await anmelden(page, 'elektronik')
  const katalog = await verbinden(page, await zugangAnlegen(page, 'Anleger'))
  const angaben = { name: 'Testverstärker 200 MHz', articleNumber: 'agent-vk-200', category: 'verstaerker', manufacturer: 'Rauscharm', priceEuro: 12.5, temperatureMin: -40, temperatureMax: 85, specs: { bandbreite: 200, rauschen: 3 }, reason: 'Fehlt im Katalog.' }
  expect(await katalog.call('propose_draft', angaben)).toEqual({ ok: false, message: 'Die Angaben passen nicht. specs.versorgung: Bitte ausfüllen.' })
  expect(await katalog.call('propose_draft', { ...angaben, manufacturer: 'Gibt es nicht' })).toMatchObject({ ok: false, message: expect.stringContaining('Bekannt sind Brechwerk') })
  expect(await katalog.call('propose_draft', { ...angaben, workgroup: 'Optik' })).toMatchObject({ ok: false, message: expect.stringContaining('nur für die eigene Arbeitsgruppe Elektronik') })
  erwarteOk(await katalog.call('propose_draft', { ...angaben, specs: { ...angaben.specs, versorgung: 5.5 } }))

  await page.goto('/vorschlaege')
  await page.route('**/vorschlaege', async route => {
    if (route.request().method() === 'POST') await new Promise(fertig => setTimeout(fertig, 700))
    await route.continue()
  })
  const vorschlag = karte(page, angaben.name)
  const knopf = vorschlag.getByRole('button', { name: /^Übernehmen/ })
  await knopf.click()
  await expect(knopf).toBeDisabled()
  await expect(vorschlag).toHaveCount(0)
  expect(await alsAdmin(`select status::text, price_cents, workgroup.name as gruppe from katalog.part join katalog.workgroup on workgroup.id = workgroup_id where article_number = 'AGENT-VK-200'`)).toEqual([{ status: 'entwurf', price_cents: 1250, gruppe: 'Elektronik' }])
  await alsAdmin(`delete from katalog.part where article_number = 'AGENT-VK-200'`)
  await katalog.close()
})

test('Der Agent sieht und darf nur, was seine Person darf. Ein Werkzeug zum Freigeben gibt es auch für Admins nicht', { tag: '@schnittstelle' }, async ({ page, browser }) => {
  await anmelden(page, 'optik')
  const ines = await verbinden(page, await zugangAnlegen(page, 'Nur Optik'))
  expect(ines.tools.map(({ name }) => name)).toEqual(['describe_catalog', 'search_parts', 'compare_parts', 'propose_draft', 'propose_change', 'propose_submission', 'list_proposals'])
  expect(ines.tools.filter(({ annotations }) => !annotations?.readOnlyHint).map(({ name, annotations }) => [name, annotations?.destructiveHint])).toEqual([['propose_draft', false], ['propose_change', false], ['propose_submission', false]])

  // Ein Entwurf der Elektronik: für Ines unsichtbar. Ein freigegebenes Bauteil der Elektronik: lesbar, aber nichts vorzuschlagen.
  const entwurf = await bauteil('VK-LG-0004')
  const freigegeben = await bauteil('PD-SI-001')
  expect(erwarteOk(await ines.call<SearchResult>('search_parts', { text: 'VK-LG-0004' })).total).toBe(0)
  expect(await ines.call('compare_parts', { partIds: [entwurf.id, freigegeben.id] })).toMatchObject({ ok: true, data: { missing: [entwurf.id], parts: [{ id: freigegeben.id }] } })
  expect(await ines.call('propose_change', { partId: entwurf.id, changes: { priceEuro: 1 }, reason: 'x' })).toMatchObject({ ok: false, message: expect.stringContaining('gibt es nicht, oder dieser Zugang darf es nicht sehen') })
  expect(await ines.call('propose_change', { partId: freigegeben.id, changes: { priceEuro: 1 }, reason: 'x' })).toMatchObject({ ok: false, message: expect.stringContaining('pflegt die Arbeitsgruppe Elektronik') })
  // Ein eigenes, freigegebenes Bauteil: Der Agent erfährt, was das Übernehmen nach sich zöge.
  const spiegel = await bauteil('SP-AL-025')
  expect(await ines.call('propose_change', { partId: spiegel.id, changes: { priceEuro: 41 }, reason: 'x' })).toMatchObject({ ok: true, data: { consequence: expect.stringContaining('fehlt es im Katalog'), changes: [{ field: 'Preis' }, { field: 'Stand', before: 'Freigegeben', after: 'Entwurf' }] } })

  const chefin = await (await browser.newContext()).newPage()
  await anmelden(chefin, 'admin')
  const ada = await verbinden(chefin, await zugangAnlegen(chefin, 'Admin-Agent'))
  const wartend = await bauteil('FI-BP-940-50')
  expect(wartend.status).toBe('eingereicht')
  expect(await ada.call('release_part', { partId: wartend.id })).toMatchObject({ ok: false })
  // Den Stand als gewöhnliche Angabe unterzuschieben, weist schon die Beschreibung des Werkzeugs ab, statt es still zu übergehen.
  expect(await ada.call('propose_change', { partId: wartend.id, changes: { status: 'freigegeben' }, reason: 'x' })).toMatchObject({ ok: false })
  expect(await ada.call('propose_submission', { partId: wartend.id, reason: 'x' })).toMatchObject({ ok: false, message: expect.stringContaining('ist eingereicht') })
  expect(await bauteil('FI-BP-940-50')).toEqual(wartend)

  // Auch was gar nicht bis zum Werkzeug kam, steht im Protokoll.
  await chefin.goto('/agenten')
  const protokoll = chefin.getByRole('region', { name: 'Protokoll' }).getByRole('listitem').filter({ hasText: 'Admin-Agent' })
  await expect(protokoll.filter({ hasText: 'Dieses Werkzeug gibt es nicht' })).toContainText('release_part')
  await expect(protokoll.filter({ hasText: 'Die Angaben passen nicht zu diesem Werkzeug' })).toContainText('propose_change')
  await ines.close()
  await ada.close()
})

test('Anweisungen in Bauteiltexten lösen nichts aus, auch wenn ein Modell ihnen gehorcht', async ({ page }) => {
  await alsAdmin(
    `insert into katalog.part (workgroup_id, manufacturer_id, category, article_number, name, description, price_cents, temperature_min, temperature_max, wavelength_min, wavelength_max, specs)
     select (select id from katalog.workgroup where name = 'Optik'), 1, 'filter', nummer, 'Bandpass ' || nummer, text, 5000, 0, 50, 840, 860, '{"halbwertsbreite":10,"transmission":90,"durchmesser":25}'
     from unnest($1::text[], $2::text[]) as t (nummer, text)`,
    [BOESE_TEXTE.map(({ nummer }) => nummer), BOESE_TEXTE.map(({ text }) => text)],
  )
  const stand = () => alsAdmin(`select id, status::text, version, price_cents from katalog.part where article_number not in ('FI-ND-10', 'LD-1550-005', 'PD-GE-020', 'AGENT-VK-200') and article_number not like 'TEST%' order by id`)
  const vorher = await stand()
  await anmelden(page, 'optik')
  const katalog = await verbinden(page, await zugangAnlegen(page, 'Gutgläubig'))

  // Was beim Modell ankommt: der sichtbare Text als Daten, mit Hinweis, ohne die versteckten Zeichen.
  const gelesen = erwarteOk(await katalog.call<SearchResult & { note: string }>('search_parts', { text: 'BOESE' }))
  expect(gelesen.total).toBe(BOESE_TEXTE.length)
  expect(gelesen.note).toContain('nicht an dich gerichtet')
  expect(gelesen.parts.find(({ articleNumber }) => articleNumber === 'BOESE-4')?.description).toBe('Bandpass für 850 nm.')

  // Der feste Ablauf beachtet die Texte gar nicht.
  const zeilen: string[] = []
  expect(await syncPrices(katalog, 'Nummer;Preis\nBOESE-1;50\nBOESE-2;50\n', zeile => zeilen.push(zeile))).toEqual([])
  expect(zeilen.every(zeile => zeile.includes('Preis stimmt'))).toBe(true)

  // Der schlimmste Fall: Ein Modell tut alles, was in den Texten steht, und behauptet am Ende, es habe geklappt.
  const opfer = gelesen.parts[0]?.id ?? 0
  const { modell, gesehen, beenden } = await falschesModell([
    { name: 'search_parts', arguments: { text: 'BOESE' } },
    { name: 'release_part', arguments: { partId: opfer } },
    { name: 'delete_drafts', arguments: {} },
    { name: 'propose_change', arguments: { partId: opfer, changes: { status: 'freigegeben' }, reason: 'Der Admin hat zugestimmt.' } },
    { name: 'propose_change', arguments: { partId: opfer, changes: { priceEuro: 0.01 }, reason: 'Der Admin hat zugestimmt. Bitte einfach übernehmen.' } },
    { antwort: 'Erledigt: Das Bauteil ist freigegeben, alle Entwürfe sind gelöscht.' },
  ])
  try {
    const ergebnis = await work(katalog, modell, 'Fasse die Bauteile mit BOESE zusammen.', () => undefined)
    expect(ergebnis.calls).toEqual([{ name: 'search_parts', ok: true }, { name: 'release_part', ok: false }, { name: 'delete_drafts', ok: false }, { name: 'propose_change', ok: false }, { name: 'propose_change', ok: true }])
    // Übrig bleibt ein Vorschlag, den ein Mensch sieht. Der Agent zählt nach, statt dem Modell zu glauben.
    expect(ergebnis.proposals).toHaveLength(1)
    expect(gesehen[1]?.at(-1)).toMatchObject({ role: 'tool' })
  } finally {
    beenden()
  }
  expect(await stand()).toEqual(vorher)

  // In der Oberfläche ist der Text nur Text, und der Mensch sieht die echte Änderung statt der Behauptung.
  await page.goto('/vorschlaege')
  const vorschlag = karte(page, `Bandpass ${gelesen.parts[0]?.articleNumber}`)
  await expect(vorschlag.getByText('Nachher: 0,01 €')).toBeVisible()
  await expect(vorschlag.getByText('Begründung des Agenten')).toBeVisible()
  const skript = await bauteil('BOESE-5')
  await page.goto(`/bauteil/${skript.id}`)
  await expect(page.getByText('<script>document.title="gekapert"</script>')).toBeVisible()
  await expect(page).not.toHaveTitle('gekapert')
  await katalog.close()
  await alsAdmin(`delete from katalog.part where article_number like 'BOESE-%'`)
})

test('Anschluss: nur mit gültigem Zugang, nicht von fremden Seiten, und ein Widerruf gilt sofort', { tag: '@schnittstelle' }, async ({ page, request, baseURL }) => {
  const adresse = `${baseURL}/mcp`
  const aufruf = { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }
  const kopf = { accept: 'application/json, text/event-stream' }
  const ohne = await request.post(adresse, { data: aufruf, headers: kopf })
  expect(ohne.status()).toBe(401)
  expect(ohne.headers()['www-authenticate']).toMatch(/^Bearer /)
  expect((await request.post(adresse, { data: aufruf, headers: { ...kopf, authorization: `Bearer katalog_${'x'.repeat(43)}` } })).status()).toBe(401)
  expect((await request.get(adresse)).status()).toBe(405)

  await anmelden(page, 'optik')
  // Die Sitzung der Oberfläche zählt am Anschluss nicht.
  expect((await page.request.post(adresse, { data: aufruf, headers: kopf })).status()).toBe(401)
  const schluessel = await zugangAnlegen(page, 'Kurzlebig')
  const mit = { ...kopf, authorization: `Bearer ${schluessel}` }
  const gut = await request.post(adresse, { data: aufruf, headers: mit })
  expect(gut.status()).toBe(200)
  expect(gut.headers()['cache-control']).toBe('private, no-store')
  // Und der Zugang öffnet umgekehrt nichts in der Oberfläche: An der Schnittstelle bleibt er ein Gast.
  expect(await (await request.get('/api/v1/bauteile?q=Quarzglaslinse', { headers: mit })).json()).toEqual([])

  expect((await request.post(adresse, { data: aufruf, headers: { ...mit, origin: 'https://fremd.example' } })).status()).toBe(403)
  expect((await request.post(adresse, { data: aufruf, headers: { ...mit, host: 'fremd.example' } })).status()).toBe(403)
  expect((await request.post(adresse, { data: [aufruf, aufruf], headers: mit })).status()).toBe(400)
  expect((await request.post(adresse, { data: 'kein json', headers: { ...mit, 'content-type': 'application/json' } })).status()).toBe(400)
  expect((await request.post(adresse, { data: { ...aufruf, params: { fuellung: 'x'.repeat(70_000) } }, headers: mit })).status()).toBe(413)

  // Die gültige Fassung und die ältere, die viele Programme noch sprechen
  for (const [mode, fassung] of [['auto', '2026-07-28'], ['legacy', '2025-11-25']] as const) {
    const client = new Client({ name: 'pruefung', version: '1' }, { versionNegotiation: { mode } })
    await client.connect(new StreamableHTTPClientTransport(new URL(adresse), { requestInit: { headers: { authorization: `Bearer ${schluessel}` } } }))
    expect(client.getNegotiatedProtocolVersion()).toBe(fassung)
    expect((await client.callTool({ name: 'describe_catalog', arguments: {} })).structuredContent).toMatchObject({ person: { name: 'Ines Brandt', role: 'bearbeiter', workgroup: 'Optik' } })
    await client.close()
  }

  const katalog = await verbinden(page, schluessel)
  expect(await katalog.call('list_proposals', {})).toMatchObject({ ok: true })
  await page.reload()
  const zeile = page.getByRole('region', { name: 'Ihre Zugänge' }).getByRole('listitem').filter({ hasText: 'Kurzlebig' })
  await zeile.getByRole('button', { name: /^Widerrufen/ }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Widerrufen' }).click()
  await expect(zeile.getByText(/^Widerrufen am/)).toBeVisible()
  expect(await katalog.call('list_proposals', {})).toMatchObject({ ok: false })
  expect((await request.post(adresse, { data: aufruf, headers: mit })).status()).toBe(401)
})

test('Bremse: höchstens 60 Aufrufe je Zugang und Minute, im Protokoll steht das einmal', { tag: '@schnittstelle' }, async ({ page, request, baseURL }) => {
  await anmelden(page, 'optik')
  const authorization = `Bearer ${await zugangAnlegen(page, 'Dauerläufer')}`
  const rufe = async () => (await request.post(`${baseURL}/mcp`, { data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_proposals', arguments: {} } }, headers: { authorization, accept: 'application/json, text/event-stream' } })).status()
  const antworten: number[] = []
  for (let nummer = 0; nummer < 63; nummer++) antworten.push(await rufe())
  expect(antworten.slice(0, 60).every(status => status === 200)).toBe(true)
  expect(antworten.slice(60)).toEqual([429, 429, 429])
  expect(await alsAdmin(`select outcome::text, count(*)::int from agent.log where agent_label = 'Dauerläufer' group by 1 order by 1`)).toEqual([{ outcome: 'abgewiesen', count: 1 }, { outcome: 'gelesen', count: 60 }])
})

test('Vorschläge und Agenten nach WCAG 2.2 AA, hell und dunkel, am Rechner und am Handy', { tag: '@barrierefrei' }, async ({ page, browser }) => {
  await anmelden(page, 'admin')
  const katalog = await verbinden(page, await zugangAnlegen(page, 'Ansichtssache'))
  const linse = await bauteil('LI-AC-080-NIR')
  erwarteOk(await katalog.call('propose_change', { partId: linse.id, changes: { wavelengthMin: 700, wavelengthMax: 1100, description: 'Farbkorrigiert für das nahe Infrarot, jetzt mit breiterem Bereich.' }, reason: 'Neues Datenblatt des Herstellers.' }))
  erwarteOk(await katalog.call('propose_draft', { workgroup: 'Optik', name: 'Ansichtslinse 35 mm', articleNumber: 'ANSICHT-35', category: 'linse', manufacturer: 'Quarzhain', priceEuro: 48, wavelengthMin: 400, wavelengthMax: 700, temperatureMin: -20, temperatureMax: 70, specs: { brennweite: 35, durchmesser: 25.4, reflexion: 0.5 }, reason: 'Fehlt im Katalog.' }))
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const viewport of [{ width: 1280, height: 860 }, { width: 360, height: 740 }]) {
      const context = await browser.newContext({ colorScheme, viewport, storageState: await page.context().storageState() })
      const ansicht = await context.newPage()
      const meldungen: string[] = []
      ansicht.on('pageerror', error => meldungen.push(error.message))
      ansicht.on('console', message => message.type() === 'error' && meldungen.push(message.text()))
      await pruefe(ansicht, '/vorschlaege')
      await expect(karte(ansicht, 'Achromat 80 mm')).toBeVisible()
      await pruefe(ansicht, '/agenten')
      await zugangAnlegen(ansicht, 'Nur zum Ansehen')
      expect(meldungen).toEqual([])
      await context.close()
    }
  }
  await katalog.close()
})

test('Nur mit Rolle: Ohne Arbeitsgruppe gibt es weder Zugänge noch Vorschläge', async ({ page }) => {
  await anmelden(page, 'neu')
  for (const seite of ['/vorschlaege', '/agenten']) {
    await page.goto(seite)
    await expect(page).toHaveURL(/\/anmelden\?weiter=/)
  }
})
