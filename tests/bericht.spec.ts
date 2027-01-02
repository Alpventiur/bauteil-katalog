import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { KIND_LIST, type Check, type Kind, type Run } from '../scripts/pruefstand/arten.ts'
import { renderReport, type Report } from '../scripts/pruefstand/bericht.ts'
import { FAULTS } from '../scripts/pruefstand/fehler.ts'

/** Auch der Bericht ist eine Oberfläche: mit Fehlern darin, einem übersehenen Fehler und Text, der wie HTML aussieht. */
const check = (kind: Kind, ok: boolean, rest: Partial<Check> = {}): Check => ({ kind, name: `Prüfung ${kind} <b>x</b>`, ok, ms: 1234, ...rest })
const run: Run = {
  checks: [
    ...KIND_LIST.map(kind => check(kind, true)),
    check('ablauf', false, { message: 'Erwartet: <script>document.title="gekapert"</script>\nBekommen: etwas sehr Langes ohne Leerzeichen '.padEnd(400, 'x') }),
    check('bilder', false),
    check('last', true, { name: 'Katalog', measure: { name: 'Katalog', anzahl: 1200, fehler: 0, median: 31, p95: 48, grenze: 1500, vorlage: 29, abfragen: 14, abfragenVorlage: 14 } }),
  ],
  durations: { regeln: 400, ablauf: 65_000 },
}
const leer = Object.fromEntries(KIND_LIST.map(kind => [kind, [] as string[]])) as Record<Kind, string[]>
const report: Report = {
  run,
  meta: { commit: 'abc1234', date: new Date('2027-01-02T10:00:00Z'), machine: 'Testrechner', seconds: 75, reference: { commit: 'def5678', isSameBuild: false } },
  proof: {
    state: 'x', commit: 'abc1234', date: '2027-01-02T10:00:00Z', machine: 'Testrechner', counts: Object.fromEntries(KIND_LIST.map(kind => [kind, 1])) as Record<Kind, number>,
    findings: FAULTS.map(({ id }, index) => ({ id, seconds: 80, found: index === 0 ? leer : { ...leer, [KIND_LIST[index % KIND_LIST.length] ?? 'last']: ['Eine Prüfung', 'Noch eine'] } })),
  },
  isProofCurrent: false,
  example: null,
}

test('Prüfbericht: sagt, was nicht stimmt, zeigt Text als Text und ist selbst barrierefrei', { tag: '@barrierefrei' }, async ({ browser }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const width of [1280, 360]) {
      const page = await (await browser.newContext({ colorScheme, viewport: { width, height: 800 } })).newPage()
      await page.setContent(renderReport(report))
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 von 10 Prüfungen schlägt an')
      await expect(page).toHaveTitle('Prüfbericht | Bauteil-Katalog')
      await expect(page.getByText('<script>document.title="gekapert"</script>')).toBeVisible()
      await expect(page.getByText('Keine Art hat ihn bemerkt')).toHaveCount(1)
      await expect(page.getByText(`${FAULTS.length - 1} wurden bemerkt`)).toBeVisible()
      await page.evaluate(() => document.querySelectorAll('details').forEach(element => { element.open = true }))
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect.soft(violations.map(({ id, nodes }) => `${colorScheme} ${width}: ${id} an ${nodes.slice(0, 3).map(node => node.target.join(' ')).join(', ')}`)).toEqual([])
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} Pixel: seitlich rollbar`).toBeLessThanOrEqual(0)
      await page.context().close()
    }
  }
})
