import type { Browser, Page } from '@playwright/test'
import { DESKTOP, nameOf, PHONE, record, signIn, takePictures, VIDEO, wait, withApp, type Picture } from './lib/recording.ts'

/**
 * npm run nachweis: Bildschirmfotos und Video der laufenden Anwendung, mit frischer Datenbank.
 * Mit „bilder“ oder „video“ nur einen Teil. Das Video braucht ffmpeg im Pfad.
 */
const only = process.argv[2]

const pictures = (base: string): Picture[] => {
  const selection = async (page: Page) => {
    await page.goto(`${base}/vergleich`)
    return (await page.getByRole('link', { name: 'Beispiel ansehen' }).getAttribute('href')) ?? ''
  }
  return [
    ['1-katalog-rechner-hell', DESKTOP, 'light', async page => {
      const example = await selection(page)
      await page.goto(`${base}/?wl-von=400&wl-bis=1100&${example.split('?')[1]?.split(',', 2).join(',')}`)
    }],
    ['2-vergleich-rechner-dunkel', DESKTOP, 'dark', async page => void (await page.goto(base + (await selection(page))))],
    ['3-freigabe-rechner-hell', DESKTOP, 'light', async page => {
      await signIn(page, base, 'konto-admin')
      await page.goto(`${base}/freigaben`)
      await page.getByRole('link', { name: 'Achromat 80 mm' }).click()
      await page.getByRole('heading', { name: 'Verlauf' }).waitFor()
    }],
    ['4-datenbank-rechner-dunkel', { ...DESKTOP, viewport: { width: 1440, height: 1010 } }, 'dark', async page => {
      await signIn(page, base, 'konto-elektronik')
      await page.goto(`${base}/einblick`)
    }],
    ['5-katalog-handy-hell', PHONE, 'light', async page => void (await page.goto(base))],
    ['6-vergleich-handy-dunkel', PHONE, 'dark', async page => void (await page.goto(base + (await selection(page))))],
  ]
}

const video = (browser: Browser, base: string) => record(browser, VIDEO, 'ablauf.mp4', async page => void (await page.goto(base)), async ({ page, say, context }) => {
  say('Jeder Balken ist ein Bauteil und zeigt, in welchem Licht es arbeitet')
  await wait(2200)
  const stage = page.getByRole('img', { name: /Spektrum/ })
  const box = await stage.boundingBox()
  if (box) for (let step = 0; step <= 14; step++) {
    await page.mouse.move(box.x + box.width * (0.3 + step * 0.03), box.y + box.height * (0.12 + step * 0.05))
    await wait(110)
  }
  await page.mouse.move(700, 150, { steps: 8 })
  say('Suchen und filtern: Die Auswahl steht in der Adresse')
  await page.getByLabel('Wellenlänge von, Zahl').pressSequentially('840', { delay: 110 })
  await page.getByLabel('Wellenlänge bis, Zahl').pressSequentially('860', { delay: 110 })
  await wait(1500)
  await page.getByLabel('Laserdioden').check()
  await wait(700)
  await page.getByLabel('Fotodioden').check()
  await wait(700)
  await page.getByLabel('Filter', { exact: true }).check()
  await wait(1300)
  await page.getByRole('link', { name: 'Vergleichen: Bandpass 850 nm, schmal' }).click()
  await wait(600)
  await page.getByRole('link', { name: 'Vergleichen: Laserdiode 850 nm, 30 mW' }).click()
  await wait(600)
  await page.getByRole('link', { name: 'Vergleichen: Silizium-Fotodiode 1 mm²' }).click()
  await wait(900)
  await page.getByRole('link', { name: '3 Bauteile vergleichen' }).click()
  await page.getByRole('heading', { name: 'Vergleich', level: 1 }).waitFor()
  say('Vergleich: Kommt das Licht der Laserdiode beim Empfänger an?')
  await wait(3600)

  say('Bearbeiterin der Arbeitsgruppe Optik legt ein Bauteil an')
  await page.getByRole('link', { name: 'Anmelden' }).click()
  await wait(900)
  await signIn(page, base, 'konto-optik')
  await page.getByRole('link', { name: 'Arbeitsbereich' }).click()
  await wait(900)
  await page.getByRole('link', { name: 'Bauteil anlegen' }).click()
  await page.getByLabel('Name').pressSequentially('Bandpass 905 nm', { delay: 45 })
  await page.getByLabel('Nummer').pressSequentially('FI-BP-905-20', { delay: 45 })
  await page.getByLabel('Hersteller').selectOption({ label: 'Quarzhain' })
  await page.getByLabel('Preis in Euro').pressSequentially('112,50', { delay: 45 })
  await page.getByLabel('Beschreibung').pressSequentially('Für Abstandsmessung bei 905 nm.', { delay: 25 })
  await page.getByLabel('Kategorie').selectOption('filter')
  await page.getByLabel('Halbwertsbreite in nm').fill('20')
  await page.getByLabel('Transmission in %').fill('94')
  await page.getByLabel('Durchmesser in mm').fill('25,4')
  await page.getByLabel('Wellenlänge von (nm)').fill('895')
  await page.getByLabel('Wellenlänge bis (nm)').fill('915')
  await page.getByLabel('Temperatur von (°C)').fill('-20')
  await page.getByLabel('Temperatur bis (°C)').fill('70')
  await wait(500)
  await page.getByRole('button', { name: 'Als Entwurf speichern' }).click()
  await page.getByRole('heading', { name: 'Bandpass 905 nm', level: 1 }).waitFor()
  await wait(1500)
  await page.getByRole('button', { name: 'Zur Freigabe einreichen' }).click()
  await wait(1700)
  const partUrl = page.url()

  say('Die Arbeitsgruppe Elektronik bekommt es nicht zu sehen')
  await context.clearCookies()
  await signIn(page, base, 'konto-elektronik')
  await page.goto(partUrl)
  await wait(2200)
  await page.goto(`${base}/einblick`)
  say('Dieselbe Abfrage ohne Filter: PostgreSQL trennt die Gruppen selbst')
  await wait(3600)

  say('Ein Admin gibt frei')
  await context.clearCookies()
  await signIn(page, base, 'konto-admin')
  await page.getByRole('link', { name: /Freigaben/ }).click()
  await wait(1500)
  await page.getByRole('button', { name: /^Freigeben.*Bandpass 905 nm/ }).click()
  await wait(1700)

  say('Erst jetzt steht es für alle im Katalog')
  await page.getByRole('button', { name: nameOf('konto-admin') }).click()
  await page.getByRole('menuitem', { name: 'Abmelden' }).click()
  await page.getByRole('link', { name: 'Anmelden' }).waitFor()
  await page.getByRole('searchbox').pressSequentially('905', { delay: 130 })
  await wait(2200)
  await page.getByRole('button', { name: /dunkler Darstellung/ }).click()
  await wait(2600)
})

await withApp('katalog_nachweis', async (browser, base) => {
  if (only !== 'video') await takePictures(browser, pictures(base))
  if (only !== 'bilder') await video(browser, base)
})
