import { expect, test, type Locator } from '@playwright/test'
import { SAMPLE_PASSWORD } from '../src/lib/sample-accounts.ts'
import { anmelden, nameVon } from './hilfen.ts'

test('Suchen und filtern: Der Zustand steht in der Adresse und übersteht Neuladen und „Zurück“', async ({ page }) => {
  await page.goto('/')
  const treffer = page.locator('#treffer')
  await expect(treffer).toHaveText(/^\d+ Bauteile$/)

  await page.getByLabel('Linsen', { exact: true }).check()
  await expect(page).toHaveURL('/?kategorie=linse')
  await expect(treffer).toContainText('8 von')

  // Erst mit einer einzelnen Kategorie erscheinen deren Werte
  await page.getByLabel('Brennweite bis').fill('60')
  await expect(page).toHaveURL('/?kategorie=linse&brennweite-bis=60')
  await expect(treffer).toContainText('4 von')

  await page.getByRole('searchbox').fill('asphäre')
  await expect(treffer).toContainText('1 von')
  await expect(page.getByRole('link', { name: 'Asphäre 8 mm', exact: true })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('searchbox')).toHaveValue('asphäre')
  await expect(page.getByLabel('Linsen', { exact: true })).toBeChecked()
  await expect(treffer).toContainText('1 von')

  await page.goBack()
  await expect(page.getByRole('searchbox')).toHaveValue('')
  await expect(treffer).toContainText('4 von')

  await page.getByRole('link', { name: 'Filter zurücksetzen' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByLabel('Linsen', { exact: true })).not.toBeChecked()
})

test('Wellenlänge: Regler mit der Tastatur und Zahlenfeld liefern dasselbe Ergebnis', async ({ page }) => {
  await page.goto('/?kategorie=laserdiode')
  const treffer = page.locator('#treffer')
  await expect(treffer).toContainText('9 von')
  await page.getByLabel('Wellenlänge von, Zahl in Nanometern').fill('900')
  await expect(page).toHaveURL(url => url.searchParams.get('wl-von') === '900' && url.searchParams.get('kategorie') === 'laserdiode')
  await expect(treffer).toContainText('2 von')

  const regler = page.getByRole('slider', { name: 'Wellenlänge bis' })
  await regler.focus()
  await regler.press('PageDown')
  await regler.press('PageDown')
  await regler.press('PageDown')
  await expect(page).toHaveURL(/wl-bis=\d+/)
  await expect(treffer).toContainText('1 von')
})

test('Unsinn in der Adresse führt nicht zu einem Fehler', async ({ page }) => {
  const antwort = await page.goto(`/?kategorie=quatsch,linse&wl-von=abc&seite=-3&sortierung=;drop&brennweite-von=x&auswahl=1,x,99999999999&q=${encodeURIComponent("%' or 1=1 --")}`)
  expect(antwort?.status()).toBe(200)
  await expect(page.locator('#treffer')).toContainText('0 von')
})

test('Vergleichen: höchstens vier Bauteile nebeneinander, mit gemeinsamem Bereich', async ({ page }) => {
  await page.goto('/?q=850')
  await page.getByRole('link', { name: 'Vergleichen: Laserdiode 850 nm, 30 mW' }).click()
  await page.getByRole('link', { name: 'Vergleichen: Bandpass 850 nm, schmal' }).click()
  await page.getByRole('link', { name: '2 Bauteile vergleichen' }).click()
  await expect(page).toHaveURL(/\/vergleich\?auswahl=\d+,\d+$/)
  await expect(page.getByText('Gemeinsam nutzbar von 845 bis 855 nm.')).toBeVisible()

  // Zwei weitere über das Suchfeld, das die Schnittstelle benutzt
  for (const [suche, name] of [['Goldspiegel', 'Goldspiegel, geschützt'], ['Präzision', 'Präzisionsverstärker']] as const) {
    await page.getByRole('searchbox', { name: 'Bauteil hinzufügen' }).fill(suche)
    await page.getByRole('list', { name: 'Vorschläge' }).getByRole('button', { name }).click()
    await expect(page.getByRole('columnheader', { name })).toBeVisible()
  }
  await expect(page.getByRole('columnheader')).toHaveCount(5)
  await expect(page.getByRole('searchbox', { name: 'Bauteil hinzufügen' })).toHaveCount(0)

  await expect(page.getByRole('row', { name: /^Kategorie/ })).toContainText('Laserdiode')
  await page.getByRole('link', { name: /^Entfernen.*Goldspiegel/ }).click()
  await expect(page.getByRole('columnheader')).toHaveCount(4)
})

test('Vergleichen: Die Auswahl bleibt erhalten, wenn man zwischendurch ein Bauteil öffnet', async ({ page }) => {
  await page.goto('/?q=850')
  await page.getByRole('link', { name: 'Vergleichen: Laserdiode 850 nm, 30 mW' }).click()
  await page.getByRole('link', { name: 'Vergleichen: Bandpass 850 nm, schmal' }).click()
  const vergleich = page.getByRole('navigation', { name: 'Hauptbereiche' }).getByRole('link', { name: /^Vergleich/ })
  await expect(vergleich).toHaveAccessibleName('Vergleich 2 gewählt')

  // Ein drittes Bauteil ansehen und von seiner Seite aus dazunehmen
  await page.goto(`/?q=goldspiegel&auswahl=${new URL(page.url()).searchParams.get('auswahl')}`)
  await page.getByRole('link', { name: 'Goldspiegel, geschützt', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Goldspiegel, geschützt')
  await expect(vergleich).toHaveAccessibleName('Vergleich 2 gewählt')
  await page.getByRole('link', { name: 'Zum Vergleich' }).click()
  await page.getByRole('link', { name: '3 Bauteile vergleichen' }).click()

  // Aus dem Vergleich heraus ist es schon gewählt, der Rückweg führt direkt dorthin
  await page.getByRole('columnheader').getByRole('link', { name: 'Goldspiegel, geschützt', exact: true }).click()
  await page.getByRole('link', { name: 'Vergleich ansehen' }).click()
  await expect(page.getByRole('columnheader')).toHaveCount(4)
})

test('Vergleichen: Zwei schnelle Klicks zählen beide, auch wenn der Server langsam antwortet', async ({ page }) => {
  await page.goto('/?q=850')
  await page.route(url => url.searchParams.has('_rsc'), async route => {
    await new Promise(done => setTimeout(done, 700))
    await route.continue()
  })
  const vergleich = page.getByRole('navigation', { name: 'Hauptbereiche' }).getByRole('link', { name: /^Vergleich/ })
  await page.getByRole('link', { name: 'Vergleichen: Laserdiode 850 nm, 30 mW' }).click()
  await page.getByRole('link', { name: 'Vergleichen: Bandpass 850 nm, schmal' }).click()
  await expect(vergleich).toHaveAccessibleName('Vergleich 2 gewählt')

  // Genauso beim Herausnehmen
  await page.getByRole('link', { name: 'Gewählt: Laserdiode 850 nm, 30 mW, aus dem Vergleich nehmen' }).click()
  await page.getByRole('link', { name: 'Gewählt: Bandpass 850 nm, schmal, aus dem Vergleich nehmen' }).click()
  await expect(vergleich).toHaveAccessibleName('Vergleich')
})

test('Vom Entwurf bis in den Katalog: Bearbeiter legt an, Admin gibt frei, Gast sieht es erst danach', async ({ browser }) => {
  const [bearbeiterin, kollege, admin, gast] = await Promise.all(Array.from({ length: 4 }, async () => (await browser.newContext()).newPage()))
  if (!bearbeiterin || !kollege || !admin || !gast) throw new Error('Browserfenster fehlt')
  const name = 'Testspiegel 1064 nm'

  await anmelden(bearbeiterin, 'optik')
  await bearbeiterin.getByRole('link', { name: 'Arbeitsbereich' }).click()
  await bearbeiterin.getByRole('link', { name: 'Bauteil anlegen' }).click()
  await bearbeiterin.getByLabel('Name').fill(name)
  await bearbeiterin.getByLabel('Nummer').fill('SP-DI-025-VIS')
  await bearbeiterin.getByLabel('Hersteller').selectOption({ label: 'Quarzhain' })
  await bearbeiterin.getByLabel('Preis in Euro').fill('84,50')
  await bearbeiterin.getByLabel('Kategorie').selectOption('spiegel')
  await bearbeiterin.getByLabel('Reflexionsgrad in %').fill('99,5')
  await bearbeiterin.getByLabel('Durchmesser in mm').fill('25,4')
  await bearbeiterin.getByLabel('Wellenlänge von (nm)').fill('1030')
  await bearbeiterin.getByLabel('Wellenlänge bis (nm)').fill('1090')
  await bearbeiterin.getByLabel('Temperatur von (°C)').fill('-20')
  await bearbeiterin.getByLabel('Temperatur bis (°C)').fill('80')

  // Die Dicke fehlt noch: Meldung am Feld, und nichts Eingetipptes geht verloren
  await bearbeiterin.getByRole('button', { name: 'Als Entwurf speichern' }).click()
  await expect(bearbeiterin.getByLabel('Dicke in mm')).toHaveAccessibleDescription('Bitte ausfüllen')
  await expect(bearbeiterin.getByLabel('Hersteller')).toHaveValue(/\d+/)
  await bearbeiterin.getByLabel('Dicke in mm').fill('6')
  // Die Nummer gibt es in der Gruppe schon
  await bearbeiterin.getByRole('button', { name: 'Als Entwurf speichern' }).click()
  await expect(bearbeiterin.getByLabel('Nummer')).toHaveAccessibleDescription(/gibt es in der Arbeitsgruppe schon/)
  await bearbeiterin.getByLabel('Nummer').fill('test-sp-1064')
  await bearbeiterin.getByRole('button', { name: 'Als Entwurf speichern' }).click()

  await expect(bearbeiterin.getByRole('heading', { name, level: 1 })).toBeVisible()
  await expect(bearbeiterin.getByText('84,50 €')).toBeVisible()
  await expect(bearbeiterin.getByText('TEST-SP-1064')).toBeVisible()
  const adresse = new URL(bearbeiterin.url()).pathname

  // Solange es ein Entwurf ist, gibt es das Bauteil für Gäste und die andere Gruppe nicht, auch nicht über die Schnittstelle
  expect((await gast.goto(adresse))?.status()).toBe(404)
  expect((await gast.request.get(`/api/v1${adresse.replace('bauteil', 'bauteile')}`)).status()).toBe(404)
  await anmelden(kollege, 'elektronik')
  expect((await kollege.goto(adresse))?.status()).toBe(404)
  expect((await kollege.goto(`${adresse}/bearbeiten`))?.status()).toBe(404)

  await bearbeiterin.getByRole('button', { name: 'Zur Freigabe einreichen' }).click()
  await expect(bearbeiterin.getByText('Wartet auf die Freigabe durch einen Admin.')).toBeVisible()
  // Das Formular ist weg, die Meldung für Vorleseprogramme muss trotzdem ankommen
  await expect(bearbeiterin.getByRole('status').filter({ hasText: 'Eingereicht. Ein Admin kann das Bauteil jetzt freigeben.' })).toHaveCount(1)
  await expect(bearbeiterin.getByRole('button', { name: 'Freigeben' })).toHaveCount(0)
  expect((await gast.goto(adresse))?.status()).toBe(404)

  await anmelden(admin, 'admin')
  await admin.getByRole('link', { name: /Freigaben/ }).click()
  await admin.getByRole('button', { name: new RegExp(`^Freigeben.*${name}`) }).click()
  await expect(admin.getByRole('link', { name })).toHaveCount(0)
  await expect(admin.getByRole('status').filter({ hasText: 'Freigegeben. Das Bauteil steht jetzt für alle im Katalog.' })).toHaveCount(1)

  expect((await gast.goto(adresse))?.status()).toBe(200)
  await expect(gast.getByRole('heading', { name, level: 1 })).toBeVisible()
  await expect(gast.getByRole('heading', { name: 'Verlauf' })).toHaveCount(0)
  await gast.goto('/?q=testspiegel')
  await expect(gast.getByRole('link', { name, exact: true })).toBeVisible()

  // Eine Änderung nimmt die Freigabe zurück
  await bearbeiterin.goto(`${adresse}/bearbeiten`)
  await bearbeiterin.getByLabel('Preis in Euro').fill('90')
  await bearbeiterin.getByRole('button', { name: 'Als Entwurf speichern' }).click()
  await expect(bearbeiterin.getByRole('button', { name: 'Zur Freigabe einreichen' })).toBeVisible()
  expect((await gast.goto(adresse))?.status()).toBe(404)

  await bearbeiterin.getByRole('button', { name: 'Entwurf löschen' }).click()
  await bearbeiterin.getByRole('button', { name: 'Endgültig löschen' }).click()
  await expect(bearbeiterin).toHaveURL('/arbeitsbereich')
  await expect(bearbeiterin.getByRole('link', { name })).toHaveCount(0)
})

test('Zwei ändern dasselbe Bauteil: Der Zweite überschreibt den Ersten nicht', async ({ browser }) => {
  const [erste, zweite] = await Promise.all(Array.from({ length: 2 }, async () => (await browser.newContext()).newPage()))
  if (!erste || !zweite) throw new Error('Browserfenster fehlt')
  await anmelden(erste, 'elektronik')
  await anmelden(zweite, 'admin')
  await erste.goto('/arbeitsbereich')
  await erste.getByRole('link', { name: 'Germanium-Fotodiode' }).click()
  await expect(erste.getByRole('heading', { level: 1 })).toHaveText('Germanium-Fotodiode')
  const formular = `${new URL(erste.url()).pathname}/bearbeiten`
  await erste.goto(formular)
  await zweite.goto(formular)

  await erste.getByLabel('Preis in Euro').fill('170')
  await erste.getByRole('button', { name: 'Als Entwurf speichern' }).click()
  await expect(erste.getByText('170,00 €')).toBeVisible()
  await zweite.getByLabel('Preis in Euro').fill('99')
  await zweite.getByRole('button', { name: 'Als Entwurf speichern' }).click()
  await expect(zweite.getByText(/Jemand anders hat das Bauteil inzwischen geändert/)).toBeFocused()
  await expect(zweite.getByLabel('Preis in Euro')).toHaveValue('99')
})

test('Rollen: Eine Änderung gilt sofort, ohne neue Anmeldung', async ({ browser }) => {
  const [admin, neu] = await Promise.all(Array.from({ length: 2 }, async () => (await browser.newContext()).newPage()))
  if (!admin || !neu) throw new Error('Browserfenster fehlt')
  await anmelden(neu, 'neu')
  await expect(neu.getByRole('link', { name: 'Arbeitsbereich' })).toHaveCount(0)
  await neu.goto('/arbeitsbereich')
  await expect(neu).toHaveURL(/\/anmelden\?weiter=/)

  await anmelden(admin, 'admin')
  await admin.goto('/rollen')
  const rolle = admin.getByLabel(`Rolle von ${nameVon('neu')}`)
  const gruppe = admin.getByLabel(`Arbeitsgruppe von ${nameVon('neu')}`)
  const zeile = admin.getByRole('listitem').filter({ has: rolle })
  await rolle.selectOption('bearbeiter')
  await zeile.getByRole('button', { name: 'Speichern' }).click()
  await expect(zeile.getByText('Bearbeiter brauchen eine Arbeitsgruppe.')).toBeVisible()
  await expect(rolle).toHaveValue('bearbeiter')
  await gruppe.selectOption({ label: 'Elektronik' })
  await zeile.getByRole('button', { name: 'Speichern' }).click()
  await expect(zeile.getByText('Gespeichert für Tom Weiss.')).toBeVisible()
  await expect(rolle).toHaveValue('bearbeiter')
  await expect(gruppe.locator('option:checked')).toHaveText('Elektronik')

  await neu.goto('/arbeitsbereich')
  await expect(neu.getByRole('heading', { name: 'Arbeitsgruppe Elektronik' })).toBeVisible()
  await expect(neu.getByRole('heading', { name: 'Arbeitsgruppe Optik' })).toHaveCount(0)

  await rolle.selectOption('gast')
  // Fertig ist das Speichern erst, wenn der Server antwortet. Vorher neu zu laden, zeigte noch den alten Stand.
  const gespeichert = admin.waitForResponse(antwort => antwort.request().method() === 'POST' && new URL(antwort.url()).pathname === '/rollen')
  await zeile.getByRole('button', { name: 'Speichern' }).click()
  await gespeichert
  await expect(gruppe).toBeDisabled()
  await expect(zeile.getByText('Gespeichert für Tom Weiss.')).toBeVisible()
  await neu.reload()
  await expect(neu).toHaveURL(/\/anmelden/)
})

test('Schnittstelle: dieselben Rechte wie die Seiten, klare Absagen, nichts für Zwischenspeicher', { tag: '@schnittstelle' }, async ({ page, request }) => {
  // Ein Entwurf der Optik. Gäste bekommen ihn nicht, die Bearbeiterin der Gruppe schon.
  const suche = '/api/v1/bauteile?q=Quarzglaslinse'
  expect(await (await request.get(suche)).json()).toEqual([])
  const offen = await request.get('/api/v1/bauteile?limit=50')
  const bauteile = (await offen.json()) as { status: string }[]
  expect(bauteile.length).toBeGreaterThan(40)
  expect(bauteile.every(({ status }) => status === 'freigegeben')).toBe(true)
  // Die Antwort hängt von der Anmeldung ab und darf deshalb nirgends aufgehoben werden.
  expect(offen.headers()['cache-control']).toBe('private, no-store')

  expect((await request.get('/api/v1/bauteile?limit=999')).status()).toBe(400)
  expect((await request.get('/api/v1/bauteile/abc')).status()).toBe(400)
  expect((await request.get('/api/v1/hersteller')).status()).toBe(404)
  expect(await (await request.get('/api/bereit')).json()).toEqual({ bereit: true })
  // Daneben liegt eine gewöhnliche Fehlerseite. Auch sie bekommt die Content-Security-Policy und lässt sich nirgends einbetten.
  const fehlerseite = await request.get('/api/gibt-es-nicht')
  expect(fehlerseite.status()).toBe(404)
  expect(fehlerseite.headers()['content-security-policy']).toContain("frame-ancestors 'none'")
  expect((await request.post('/api/v1/bauteile', { data: { name: 'x' } })).status()).toBe(405)

  await anmelden(page, 'optik')
  expect(await (await page.request.get(suche)).json()).toMatchObject([{ articleNumber: 'LI-QG-050-UV', status: 'entwurf', workgroup: 'Optik' }])
})

test('Am Formular vorbei: Ein Verweis auf etwas, das es nicht gibt, endet mit einer Meldung statt auf der Fehlerseite', async ({ page }) => {
  // Die Auswahlfelder bieten nur an, was es gibt. Wer die Anfrage selbst baut, ist daran nicht gebunden.
  const waehleUnbekanntes = async (feld: Locator) => {
    await feld.evaluate((select: HTMLSelectElement) => select.add(new Option('Gibt es nicht', '999999')))
    await feld.selectOption('999999')
  }
  await anmelden(page, 'admin')
  await page.goto('/arbeitsbereich/neu')
  const angaben = { Name: 'Verstärker ohne Hersteller', Nummer: 'TEST-OHNE', 'Preis in Euro': '5', 'Temperatur von (°C)': '0', 'Temperatur bis (°C)': '50' }
  for (const [feld, wert] of Object.entries(angaben)) await page.getByLabel(feld).fill(wert)
  await page.getByLabel('Kategorie').selectOption('verstaerker')
  for (const feld of ['Bandbreite in MHz', 'Spannungsrauschen', 'Versorgung höchstens in V']) await page.getByLabel(feld).fill('5')
  await waehleUnbekanntes(page.getByLabel('Hersteller'))
  await page.getByRole('button', { name: 'Als Entwurf speichern' }).click()
  await expect(page.getByText(/Den gewählten Hersteller oder die Arbeitsgruppe gibt es nicht mehr/)).toBeFocused()
  await expect(page.getByLabel('Name')).toHaveValue(angaben.Name)

  await page.goto('/rollen')
  const gruppe = page.getByLabel(`Arbeitsgruppe von ${nameVon('optik')}`)
  const zeile = page.getByRole('listitem').filter({ has: gruppe })
  await waehleUnbekanntes(gruppe)
  await zeile.getByRole('button', { name: 'Speichern' }).click()
  await expect(zeile.getByText(/Diese Arbeitsgruppe gibt es nicht mehr/)).toBeVisible()
})

test('Anmeldung nicht erreichbar: Die Meldung gibt nicht dem Passwort die Schuld', async ({ page }) => {
  await page.route('**/api/auth/sign-in/email', route => route.abort())
  await page.goto('/anmelden')
  await page.getByRole('button', { name: `Anmelden als ${nameVon('optik')}` }).click()
  await expect(page.getByText('Die Anmeldung ist gerade nicht erreichbar.')).toBeVisible()
  await expect(page.getByRole('button', { name: `Anmelden als ${nameVon('optik')}` })).toBeEnabled()
})

test('Anmeldung: falsches Passwort, Bremse beim Durchprobieren und Abmelden', async ({ page, request }) => {
  await page.goto('/anmelden')
  await page.getByLabel('E-Mail', { exact: true }).fill('optik@katalog.example')
  await page.getByLabel('Passwort', { exact: true }).fill('falsch-geraten')
  await page.locator('form').getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByText('E-Mail oder Passwort stimmt nicht.')).toBeVisible()
  await page.getByLabel('Passwort', { exact: true }).fill(SAMPLE_PASSWORD)
  await page.locator('form').getByRole('button', { name: 'Anmelden' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('button', { name: nameVon('optik') })).toBeVisible()

  // Von allem, was Better Auth mitbringt, ist nur offen, was die Anmeldung braucht. Den eigenen Namen ändern oder die Sitzung auslesen geht nicht.
  const herkunft = { origin: new URL(page.url()).origin }
  expect((await page.request.post('/api/auth/update-user', { data: { name: nameVon('admin') }, headers: herkunft })).status()).toBe(404)
  expect((await page.request.post('/api/auth/change-password', { data: { currentPassword: SAMPLE_PASSWORD, newPassword: 'ein-anderes-passwort' }, headers: herkunft })).status()).toBe(404)
  expect((await page.request.get('/api/auth/get-session')).status()).toBe(404)

  await page.getByRole('button', { name: nameVon('optik') }).click()
  await page.getByRole('menuitem', { name: 'Abmelden' }).click()
  await expect(page.getByRole('link', { name: 'Anmelden' })).toBeVisible()

  // Gezählt wird je Konto. Sich bei jedem Versuch als andere Adresse auszugeben, hilft deshalb nicht.
  // Die Versuche gelten einer Adresse ohne Konto, damit die übrigen Prüfungen nicht mitgebremst werden. Die Bremse macht da keinen Unterschied.
  const versuch = (nummer: number) =>
    request.post('/api/auth/sign-in/email', { data: { email: 'Niemand@katalog.example', password: 'falsch-geraten' }, headers: { 'x-forwarded-for': `203.0.113.${nummer}` } })
  const antworten: number[] = []
  for (let nummer = 1; nummer <= 21; nummer++) antworten.push((await versuch(nummer)).status())
  expect(antworten.slice(0, 20).every(status => status === 401)).toBe(true)
  expect(antworten.at(-1)).toBe(429)
  // Die Schreibweise der Adresse ändert nichts, und andere Konten bleiben erreichbar.
  expect((await request.post('/api/auth/sign-in/email', { data: { email: 'NIEMAND@katalog.example', password: 'falsch-geraten' } })).status()).toBe(429)
  // Better Auth nähme die Anmeldung auch als Formular an. An der Bremse vorbei führt das nicht: Es zählt nur JSON, alles andere wird abgelehnt.
  expect((await request.post('/api/auth/sign-in/email', { form: { email: 'niemand@katalog.example', password: 'falsch-geraten' } })).status()).toBe(400)
  // Auch JSON, das sich als einfacher Text ausgibt, zählt nicht. So ein Formular könnte eine fremde Seite abschicken.
  const alsText = { headers: { 'content-type': 'text/plain' }, data: JSON.stringify({ email: 'neu@katalog.example', password: SAMPLE_PASSWORD }) }
  expect((await request.post('/api/auth/sign-in/email', alsText)).status()).toBe(400)
  expect((await request.post('/api/auth/sign-in/email', { data: { email: 'neu@katalog.example', password: SAMPLE_PASSWORD } })).status()).toBe(200)
})

test('Anmeldung über die Einrichtung: Wer neu ist, kommt als Gast und bekommt seine Rolle vom Admin', async ({ browser }) => {
  const [mara, admin] = await Promise.all(Array.from({ length: 2 }, async () => (await browser.newContext()).newPage()))
  if (!mara || !admin) throw new Error('Browserfenster fehlt')
  await mara.goto('/anmelden')
  await mara.getByRole('button', { name: 'Weiter zur Einrichtung' }).click()
  await expect(mara.getByRole('heading', { name: 'Testanbieter' })).toBeVisible()
  await mara.getByRole('button', { name: /Mara Vogt/ }).click()
  await expect(mara).toHaveURL('/')
  await expect(mara.getByRole('button', { name: 'Mara Vogt' })).toBeVisible()
  await mara.goto('/arbeitsbereich')
  await expect(mara).toHaveURL(/\/anmelden\?weiter=/)

  await anmelden(admin, 'admin')
  await admin.goto('/rollen')
  const rolle = admin.getByLabel('Rolle von Mara Vogt')
  await rolle.selectOption('bearbeiter')
  await admin.getByLabel('Arbeitsgruppe von Mara Vogt').selectOption({ label: 'Optik' })
  const zeile = admin.getByRole('listitem').filter({ has: rolle })
  await zeile.getByRole('button', { name: 'Speichern' }).click()
  await expect(zeile.getByText('Gespeichert für Mara Vogt.')).toBeVisible()

  await mara.goto('/arbeitsbereich')
  await expect(mara.getByRole('heading', { name: 'Arbeitsgruppe Optik' })).toBeVisible()
})

test('Anmeldung über die Einrichtung: Eine bekannte E-Mail öffnet kein fremdes Konto, und Abbrechen geht', async ({ page }) => {
  const weiter = async (person: string | RegExp) => {
    await page.goto('/anmelden')
    await page.getByRole('button', { name: 'Weiter zur Einrichtung' }).click()
    await page.getByRole('button', { name: person }).click()
  }
  await weiter(/Ines Brandt/)
  await expect(page.getByText('Zu dieser E-Mail gibt es hier schon ein Konto mit Passwort.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Anmelden' })).toBeVisible()
  await weiter('Abbrechen')
  await expect(page.getByText('Die Anmeldung bei der Einrichtung wurde abgebrochen.')).toBeVisible()

  // Wohin es nach der Anmeldung geht, lässt sich nicht auf eine fremde Seite umbiegen. Andere Anbieter gibt es nicht.
  for (const callbackURL of ['https://fremd.example', '//fremd.example', '/\\fremd.example', undefined]) {
    expect((await page.request.post('/api/auth/sign-in/social', { data: { provider: 'einrichtung', callbackURL } })).status()).toBe(400)
  }
  expect((await page.request.get('/api/auth/callback/google?code=x&state=y')).status()).toBe(404)
  const gefaelscht = await page.request.get('/api/auth/callback/einrichtung?code=x&state=y', { maxRedirects: 0 })
  expect(gefaelscht.status()).toBe(302)
  expect((await page.context().cookies()).some(({ name }) => name.includes('session_token'))).toBe(false)
})
