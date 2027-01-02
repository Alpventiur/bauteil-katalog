import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'
import pg from 'pg'
import { connect, type Catalog } from '../agent/catalog.ts'
import { SAMPLE_ACCOUNTS } from '../src/lib/sample-accounts.ts'

export type Konto = 'optik' | 'elektronik' | 'admin' | 'neu'

export const nameVon = (konto: Konto): string => SAMPLE_ACCOUNTS.find(({ id }) => id === `konto-${konto}`)?.name ?? ''

/** Meldet über die Anmeldeseite an, so wie ein Mensch es täte. */
export async function anmelden(page: Page, konto: Konto): Promise<void> {
  await page.goto('/anmelden')
  await page.getByRole('button', { name: `Anmelden als ${nameVon(konto)}` }).click()
  await expect(page.getByRole('button', { name: nameVon(konto) })).toBeVisible()
  await expect(page).toHaveURL('/')
}

/** axe findet nur einen Teil aller Hürden. Tastatur und Handybreite prüfen die Tests zusätzlich. */
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

export async function pruefe(page: Page, seite: string): Promise<void> {
  await page.goto(seite)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze()
  expect.soft(violations.map(({ id, nodes }) => `${seite}: ${id} an ${nodes.map(node => node.target.join(' ')).join(', ')}`)).toEqual([])
  // axe lässt einen Platzhalter als Beschriftung gelten. Er verschwindet aber beim Tippen, und nicht jedes Vorleseprogramm nennt ihn.
  const unbeschriftet = await page.locator('input:not([type=hidden]), select, textarea').evaluateAll(felder =>
    felder.filter(feld => !(feld as HTMLInputElement).labels?.length && !feld.hasAttribute('aria-label') && !feld.hasAttribute('aria-labelledby')).map(feld => feld.outerHTML.slice(0, 120)))
  expect.soft(unbeschriftet, `${seite}: Felder ohne echte Beschriftung`).toEqual([])
  const breiter = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect.soft(breiter, `${seite}: seitlich rollbar`).toBeLessThanOrEqual(0)
}

/** Legt über die Oberfläche einen Zugang an. Der Schlüssel steht nur in dieser einen Antwort. */
export async function zugangAnlegen(page: Page, name: string): Promise<string> {
  await page.goto('/agenten')
  await page.getByLabel('Name des Agenten').fill(name)
  await page.getByRole('button', { name: 'Zugang anlegen' }).click()
  const feld = page.getByTestId('Schlüssel')
  await expect(feld).toHaveText(/^katalog_[\w-]{43}$/)
  return (await feld.textContent()) ?? ''
}

/** Ein Agent am echten Anschluss der laufenden Anwendung */
export const verbinden = (page: Page, schluessel: string): Promise<Catalog> => connect(`${new URL(page.url()).origin}/mcp`, schluessel)

/** Ein Blick in die Datenbank an der Oberfläche vorbei, mit den Rechten der Admin. Für Prüfungen, ob sich wirklich nichts geändert hat. */
export async function alsAdmin<T extends pg.QueryResultRow>(sql: string, werte: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query('begin')
    await client.query(`select set_config('app.role', 'admin', true), set_config('app.user_id', 'konto-admin', true)`)
    const { rows } = await client.query<T>(sql, werte)
    await client.query('commit')
    return rows
  } finally {
    await client.end()
  }
}
