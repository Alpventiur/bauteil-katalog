import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Measure } from '../scripts/pruefstand/arten.ts'
import { alsAdmin, anmelden, verbinden, zugangAnlegen } from './hilfen.ts'

/**
 * Last in kleinem Umfang: Anwendung, Datenbank und Messung laufen auf demselben Rechner, ohne Netz dazwischen.
 * Das sagt nicht, wie viele Besucher ein Server aushält. Es zeigt, ob etwas deutlich langsamer geworden ist und ob Gleichzeitiges richtig bleibt.
 */
const GLEICHZEITIG = 10
const RUNDEN = 3
const RUNDE_MS = 1200
/** So viel langsamer als die Vorlage aus demselben Lauf gilt als auffällig. Ein Rechner, auf dem nebenher etwas läuft, schwankt. */
const FAKTOR = 2
const SPIELRAUM_MS = 15
/** So viele Abfragen mehr je Aufruf sind in Ordnung. Die Zahl hängt nicht vom Rechner ab und verrät, wenn je Zeile eine Abfrage dazukommt. */
const MEHR_ABFRAGEN = 5

type Vorlagen = Record<string, { median: number; abfragen: number }>

const { PRUEFSTAND_VORLAGE = '.local/pruefstand/vorlage', PRUEFSTAND_MODUS, PRUEFSTAND_ZAEHLER = '' } = process.env
const TEMPO = join(PRUEFSTAND_VORLAGE, 'tempo.json')
const vorlagen = (): Vorlagen => (existsSync(TEMPO) ? (JSON.parse(readFileSync(TEMPO, 'utf8')) as Vorlagen) : {})
const anteil = (sortiert: number[], teil: number): number => sortiert[Math.min(sortiert.length - 1, Math.floor(sortiert.length * teil))] ?? Number.POSITIVE_INFINITY

/** Zwischen Anwendung und Datenbank sitzt ein Zähler (scripts/pruefstand/zaehler.ts). */
const zaehlerstand = async (): Promise<number> => Number(await (await fetch(PRUEFSTAND_ZAEHLER)).text())
async function abfragenFuer(adresse: string): Promise<number> {
  const vorher = await zaehlerstand()
  await (await fetch(adresse)).arrayBuffer()
  return (await zaehlerstand()) - vorher
}

/** Zehn Leser rufen ohne Pause dieselbe Adresse auf. Es zählt die ruhigste von drei Runden, damit ein Ruckler des Rechners nichts verfälscht. */
async function belaste(adresse: string): Promise<Pick<Measure, 'anzahl' | 'fehler' | 'median' | 'p95' | 'abfragen'>> {
  const runden: { anzahl: number; fehler: number; median: number; p95: number }[] = []
  await fetch(adresse).then(antwort => antwort.arrayBuffer())
  const abfragen = await abfragenFuer(adresse)
  for (let runde = 0; runde < RUNDEN; runde++) {
    const zeiten: number[] = []
    let fehler = 0
    const ende = performance.now() + RUNDE_MS
    await Promise.all(Array.from({ length: GLEICHZEITIG }, async () => {
      while (performance.now() < ende) {
        const start = performance.now()
        const gut = await fetch(adresse).then(async antwort => antwort.ok && (await antwort.arrayBuffer()).byteLength > 0, () => false)
        zeiten.push(performance.now() - start)
        if (!gut) fehler++
      }
    }))
    zeiten.sort((a, b) => a - b)
    runden.push({ anzahl: zeiten.length, fehler, median: anteil(zeiten, 0.5), p95: anteil(zeiten, 0.95) })
  }
  const [ruhigste] = runden.toSorted((a, b) => a.median - b.median)
  const anzahl = runden.reduce((summe, runde) => summe + runde.anzahl, 0)
  return { anzahl, fehler: runden.reduce((summe, { fehler }) => summe + fehler, 0), median: ruhigste?.median ?? 0, p95: ruhigste?.p95 ?? 0, abfragen }
}

for (const [name, pfad, grenze] of [
  ['Katalog', '/', 1500],
  ['Suche mit Filtern', '/?q=linse&kategorie=linse&wl-von=400', 1500],
  ['Seite eines Bauteils', '/bauteil/1', 1000],
  ['Schnittstelle', '/api/v1/bauteile?q=850&limit=5', 500],
] as const) {
  test(`${name}: zehn gleichzeitig, ohne Fehler und nicht langsamer als vorher`, { tag: ['@last', '@tempo'] }, async ({ baseURL }, testInfo) => {
    const gemessen = await belaste(baseURL + pfad)
    if (PRUEFSTAND_MODUS === 'vorlage') {
      mkdirSync(dirname(TEMPO), { recursive: true })
      return writeFileSync(TEMPO, JSON.stringify({ ...vorlagen(), [name]: { median: gemessen.median, abfragen: gemessen.abfragen } } satisfies Vorlagen))
    }
    const vorlage = vorlagen()[name]
    const messwert: Measure = { name, ...gemessen, grenze, vorlage: vorlage?.median, abfragenVorlage: vorlage?.abfragen }
    await testInfo.attach('messwert', { body: JSON.stringify(messwert), contentType: 'application/json' })
    expect(gemessen.fehler, 'fehlgeschlagene Abrufe').toBe(0)
    expect(gemessen.p95, '95 von 100 Antworten in Millisekunden').toBeLessThan(grenze)
    if (!vorlage) return
    expect.soft(gemessen.median, `Mitte in Millisekunden, Vorlage ${vorlage.median.toFixed(0)}`).toBeLessThan(vorlage.median * FAKTOR + SPIELRAUM_MS)
    expect.soft(gemessen.abfragen, `Abfragen an die Datenbank je Aufruf, Vorlage ${vorlage.abfragen}`).toBeLessThanOrEqual(vorlage.abfragen + MEHR_ABFRAGEN)
  })
}

test('Zehn speichern gleichzeitig dasselbe Bauteil: Genau einer kommt durch', { tag: '@last' }, async ({ page }) => {
  const stand = () => alsAdmin<{ id: number; version: number; eintraege: number }>(`select id, version, (select count(*)::int from katalog.part_event where part_id = part.id) as eintraege from katalog.part where article_number = 'PD-GE-020'`)
  const [vorher] = await stand()
  await anmelden(page, 'elektronik')
  const formular = `/bauteil/${vorher?.id}/bearbeiten`
  await page.goto(formular)
  await page.getByLabel('Preis in Euro').fill('171')
  // Die Anfrage des Formulars wird abgefangen und dann zehnmal auf einmal geschickt, jedes Mal mit derselben Version.
  const gefangen = page.waitForRequest(anfrage => anfrage.method() === 'POST' && anfrage.url().endsWith(formular))
  await page.route(`**${formular}`, route => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await page.getByRole('button', { name: 'Als Entwurf speichern' }).click()
  const anfrage = await gefangen
  const headers = Object.fromEntries(Object.entries(await anfrage.allHeaders()).filter(([kopf]) => kopf !== 'content-length' && !kopf.startsWith(':')))
  const data = anfrage.postDataBuffer() ?? Buffer.alloc(0)
  await Promise.all(Array.from({ length: 10 }, () => page.request.post(anfrage.url(), { headers, data, maxRedirects: 0 })))
  const [nachher] = await stand()
  expect(nachher).toEqual({ id: vorher?.id, version: (vorher?.version ?? 0) + 1, eintraege: (vorher?.eintraege ?? 0) + 1 })
})

test('Ein Agent ruft 80-mal auf einmal: Die Grenze von 60 je Minute hält auch dann', { tag: '@last' }, async ({ page, baseURL }) => {
  await anmelden(page, 'optik')
  const authorization = `Bearer ${await zugangAnlegen(page, 'Sturm')}`
  const rufe = async () => {
    const antwort = await fetch(`${baseURL}/mcp`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_proposals', arguments: {} } }), headers: { authorization, 'content-type': 'application/json', accept: 'application/json, text/event-stream' } })
    await antwort.arrayBuffer()
    return antwort.status
  }
  const antworten = await Promise.all(Array.from({ length: 80 }, rufe))
  expect(antworten.filter(status => status === 200).length).toBe(60)
  expect(antworten.filter(status => status === 429).length).toBe(20)
})

test('Derselbe Vorschlag zehnmal auf einmal: Er entsteht nur einmal', { tag: '@last' }, async ({ page }) => {
  await anmelden(page, 'optik')
  const katalog = await verbinden(page, await zugangAnlegen(page, 'Doppelt'))
  const [bauteil] = await alsAdmin<{ id: number }>(`select id from katalog.part where article_number = 'SP-LA-1064'`)
  const antworten = await Promise.all(Array.from({ length: 10 }, () => katalog.call<{ proposalId: number }>('propose_change', { partId: bauteil?.id, changes: { priceEuro: 127 }, reason: 'Neue Preisliste.' })))
  expect(antworten.every(({ ok }) => ok)).toBe(true)
  expect(new Set(antworten.map(antwort => antwort.ok && antwort.data.proposalId)).size).toBe(1)
  await katalog.close()
})

test('Dreißig verschiedene Vorschläge auf einmal: Mehr als zwanzig bleiben nicht offen', { tag: '@last' }, async ({ page }) => {
  await anmelden(page, 'elektronik')
  const katalog = await verbinden(page, await zugangAnlegen(page, 'Übereifrig'))
  const [bauteil] = await alsAdmin<{ id: number }>(`select id from katalog.part where article_number = 'VK-LG-0004'`)
  const antworten = await Promise.all(Array.from({ length: 30 }, (_, nummer) => katalog.call('propose_change', { partId: bauteil?.id, changes: { priceEuro: 100 + nummer }, reason: 'Noch ein Versuch.' })))
  expect(antworten.filter(({ ok }) => ok).length).toBe(20)
  await katalog.close()
})
