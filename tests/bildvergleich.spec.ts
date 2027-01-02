import { expect, test, type Page } from '@playwright/test'
import { anmelden, verbinden, zugangAnlegen, type Konto } from './hilfen.ts'

/**
 * Vergleicht Ansichten Bildpunkt für Bildpunkt mit einer Vorlage aus demselben Lauf (scripts/pruefstand/lauf.ts).
 * Ob eine Abweichung gewollt ist, weiß nur ein Mensch. Der Bericht zeigt deshalb Vorlage, jetziges Bild und Unterschied nebeneinander.
 */
const RECHNER = { width: 1280, height: 860 }
const HANDY = { width: 360, height: 740 }

/** Ein Vorschlag, damit es Vorher und Nachher zu sehen gibt. Ein zweiter Aufruf legt keinen weiteren an. */
async function vorschlag(page: Page): Promise<void> {
  const katalog = await verbinden(page, await zugangAnlegen(page, 'Bildvergleich'))
  const gefunden = await katalog.call<{ parts: { id: number }[] }>('search_parts', { text: 'LI-AC-080-NIR' })
  const partId = gefunden.ok ? gefunden.data.parts[0]?.id : undefined
  expect(await katalog.call('propose_change', { partId, changes: { priceEuro: 79, wavelengthMin: 700, wavelengthMax: 1100 }, reason: 'Neues Datenblatt des Herstellers.' })).toMatchObject({ ok: true })
  await katalog.close()
}

interface Ansicht {
  name: string
  seite: string
  viewport: typeof RECHNER
  colorScheme: 'light' | 'dark'
  konto?: Konto
  vorher?: (page: Page) => Promise<void>
}
const ANSICHTEN: readonly Ansicht[] = [
  { name: 'Katalog am Rechner', seite: '/', viewport: RECHNER, colorScheme: 'light' },
  { name: 'Katalog am Handy', seite: '/', viewport: HANDY, colorScheme: 'dark' },
  { name: 'Gefiltert, mit Auswahl', seite: '/?kategorie=linse&wl-von=400&auswahl=1,2', viewport: RECHNER, colorScheme: 'dark' },
  { name: 'Bauteil am Handy', seite: '/bauteil/1', viewport: HANDY, colorScheme: 'light' },
  { name: 'Vergleich am Rechner', seite: '/vergleich?auswahl=37,6,14,31', viewport: RECHNER, colorScheme: 'light' },
  { name: 'Vergleich am Handy', seite: '/vergleich?auswahl=37,6', viewport: HANDY, colorScheme: 'dark' },
  { name: 'Arbeitsbereich', seite: '/arbeitsbereich', viewport: RECHNER, colorScheme: 'light', konto: 'optik' },
  { name: 'Formular am Handy', seite: '/arbeitsbereich/neu', viewport: HANDY, colorScheme: 'light', konto: 'optik' },
  { name: 'Freigaben', seite: '/freigaben', viewport: RECHNER, colorScheme: 'dark', konto: 'admin' },
  { name: 'Vorschlag am Rechner', seite: '/vorschlaege', viewport: RECHNER, colorScheme: 'light', konto: 'optik', vorher: vorschlag },
  { name: 'Vorschlag am Handy', seite: '/vorschlaege', viewport: HANDY, colorScheme: 'dark', konto: 'optik', vorher: vorschlag },
]

for (const { name, seite, viewport, colorScheme, konto, vorher } of ANSICHTEN) {
  test(name, { tag: '@bilder' }, async ({ browser }) => {
    const context = await browser.newContext({ viewport, colorScheme, reducedMotion: 'reduce' })
    const page = await context.newPage()
    if (konto) await anmelden(page, konto)
    await vorher?.(page)
    await page.goto(seite)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.waitForLoadState('networkidle')
    // Uhrzeiten sind in jedem Lauf andere. Gleich lang und an derselben Stelle bleiben sie, nur der Inhalt wird festgehalten.
    await page.evaluate(async () => {
      await document.fonts.ready
      const texte = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (texte.nextNode()) texte.currentNode.nodeValue = (texte.currentNode.nodeValue ?? '').replace(/\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/g, '01.01.2027, 12:00')
    })
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true })
    await context.close()
  })
}
