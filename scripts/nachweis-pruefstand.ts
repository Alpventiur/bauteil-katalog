import { copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, type Page } from '@playwright/test'
import { ROOT } from './lib/app.ts'
import { DESKTOP, PHONE, takePictures } from './lib/recording.ts'

/** npm run nachweis:pruefstand: legt den zuletzt geschriebenen Bericht samt zwei Bildern davon in nachweis/ ab. Vorher npm run pruefstand. */
const REPORT = join(ROOT, 'pruefbericht.html')
const TARGET = join(ROOT, 'nachweis/pruefbericht.html')
if (!existsSync(REPORT)) throw new Error('Es gibt noch keinen Bericht. Bitte zuerst npm run pruefstand')
copyFileSync(REPORT, TARGET)

const open = (heading: string) => async (page: Page) => {
  await page.goto(pathToFileURL(TARGET).href)
  await page.getByRole('heading', { name: heading }).evaluate(element => scrollTo(0, element.getBoundingClientRect().top + scrollY - 28))
}
const browser = await chromium.launch()
await takePictures(browser, [
  ['pruefstand-1-beweis-rechner-hell', { ...DESKTOP, viewport: { width: 1240, height: 1271 } }, 'light', open('Findet der Prüfstand auch etwas?')],
  ['pruefstand-2-arten-handy-dunkel', PHONE, 'dark', async page => void (await page.goto(pathToFileURL(TARGET).href))],
])
await browser.close()
