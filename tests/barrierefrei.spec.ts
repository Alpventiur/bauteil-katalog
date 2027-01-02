import { expect, test } from '@playwright/test'
import { anmelden, pruefe } from './hilfen.ts'

for (const colorScheme of ['light', 'dark'] as const) {
  for (const [geraet, viewport] of [['Rechner', { width: 1280, height: 860 }], ['Handy', { width: 360, height: 740 }]] as const) {
    test(`Hauptseiten nach WCAG 2.2 AA, ${colorScheme === 'light' ? 'hell' : 'dunkel'}, ${geraet}`, { tag: '@barrierefrei' }, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport })
      const page = await context.newPage()
      const meldungen: string[] = []
      page.on('pageerror', error => meldungen.push(error.message))
      page.on('console', message => message.type() === 'error' && meldungen.push(message.text()))
      for (const seite of ['/', '/?kategorie=linse&wl-von=400&auswahl=1,2', '/?q=gibtesnicht', '/bauteil/1', '/vergleich', '/vergleich?auswahl=37,6,14,31', '/anmelden', '/einblick']) await pruefe(page, seite)
      await anmelden(page, 'admin')
      for (const seite of ['/arbeitsbereich', '/arbeitsbereich/neu', '/bauteil/20', '/freigaben', '/rollen']) await pruefe(page, seite)
      expect(meldungen, 'Fehler in der Konsole, zum Beispiel durch die Content-Security-Policy').toEqual([])
      await context.close()
    })
  }
}

test('Mit der Tastatur: Sprungmarke, sichtbarer Fokus und Rückfrage mit Escape', { tag: '@barrierefrei' }, async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Tab')
  const sprung = page.getByRole('link', { name: 'Zum Inhalt' })
  await expect(sprung).toBeFocused()
  await expect(sprung).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.locator('#inhalt')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('searchbox')).toBeFocused()
  expect(await page.getByRole('searchbox').evaluate(element => getComputedStyle(element).outlineWidth)).toBe('3px')

  await anmelden(page, 'optik')
  await page.goto('/arbeitsbereich')
  await page.getByRole('link', { name: 'Kaltlichtspiegel' }).click()
  const knopf = page.getByRole('button', { name: 'Entwurf löschen' })
  await knopf.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog', { name: 'Entwurf löschen?' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Abbrechen' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(knopf).toBeFocused()
})

test('Hell und dunkel: Die Wahl bleibt nach dem Neuladen', { tag: '@barrierefrei' }, async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const grund = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
  const hell = await grund()
  await page.getByRole('button', { name: /hellen? und dunkler|heller und dunkler/ }).click()
  const dunkel = await grund()
  expect(dunkel).not.toBe(hell)
  await page.reload()
  expect(await grund()).toBe(dunkel)
})
