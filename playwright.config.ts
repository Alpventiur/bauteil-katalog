import { defineConfig, devices } from '@playwright/test'

/** Die Anwendung läuft schon, wenn das hier startet: Datenbank, Bau und Server stellen scripts/test.ts und scripts/pruefstand.ts bereit. */
const url = process.env.BETTER_AUTH_URL
if (!url) throw new Error('Bitte mit „npm test“, „npm run test:browser“ oder „npm run pruefstand“ starten')

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  // Höchstens zwei Browser zugleich, damit auch kleinere Rechner mitkommen.
  workers: 2,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list']],
  // Vorlagen für den Bildvergleich liegen nie im Git. Sie entstehen im selben Lauf auf demselben Rechner, sonst stritten sich die Schriften von Windows und Linux.
  snapshotPathTemplate: `${process.env.PRUEFSTAND_VORLAGE ?? '.local/pruefstand/vorlage'}/{arg}{ext}`,
  expect: { toHaveScreenshot: { maxDiffPixels: 0, threshold: 0.1, scale: 'css' } },
  use: { baseURL: url, locale: 'de-DE', trace: 'retain-on-failure', ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } },
})
