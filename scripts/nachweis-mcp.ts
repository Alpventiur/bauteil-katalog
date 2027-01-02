import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import type { Browser, Page } from '@playwright/test'
import { connect, type Proposed, type SearchResult } from '../agent/catalog.ts'
import { syncPrices } from '../agent/flows.ts'
import { withClient } from './lib/database.ts'
import { DESKTOP, PHONE, PREVIEW, record, signIn, takePictures, VIDEO, wait, withApp, type Picture } from './lib/recording.ts'

/**
 * npm run nachweis:mcp: Bilder, Video und die bewegte Vorschau der README, jeweils mit frischer Datenbank. Mit „bilder“, „video“ oder „vorschau“ nur ein Teil.
 * Alles darin läuft wirklich: Der Agent ist agent/cli.ts, seine Ausgabe wird Zeile für Zeile in ein nachgebautes Eingabefenster geschrieben.
 * Die Szene mit dem Sprachmodell gibt es nur, wenn MODELL_ADRESSE gesetzt ist.
 */
const ROOT = resolve(import.meta.dirname, '..')
const only = process.argv[2]
const { MODELL_ADRESSE } = process.env

async function createKey(page: Page, base: string, label: string): Promise<string> {
  await page.goto(`${base}/agenten`)
  await page.getByLabel('Name des Agenten').fill(label)
  await page.getByRole('button', { name: 'Zugang anlegen' }).click()
  return (await page.getByTestId('Schlüssel').textContent()) ?? ''
}

/** Füllt die Seiten für die Bilder mit echten Aufrufen zweier Agenten. */
async function fill(browser: Browser, base: string): Promise<void> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await signIn(page, base, 'konto-optik')
  const prices = await connect(`${base}/mcp`, await createKey(page, base, 'Preisabgleich'))
  await syncPrices(prices, 'Nummer;Preis\nFI-ND-10;39,90\nSP-LA-1064;131\n', () => undefined)
  const sheets = await connect(`${base}/mcp`, await createKey(page, base, 'Datenblatt-Leser'))
  const find = async (number: string) => {
    const found = await sheets.call<SearchResult>('search_parts', { text: number })
    return (found.ok && found.data.parts[0]?.id) || 0
  }
  await sheets.call('release_part', { partId: await find('FI-BP-940-50') })
  await sheets.call<Proposed>('propose_change', {
    partId: await find('LI-AC-080-NIR'),
    changes: { wavelengthMin: 700, wavelengthMax: 1100, specs: { reflexion: 0.25 } },
    reason: 'Das neue Datenblatt des Herstellers nennt einen anderen Bereich und eine bessere Vergütung.',
  })
  await prices.close()
  await sheets.close()
  await context.close()
}

const pictures = (base: string): Picture[] => [
  ['mcp-1-vorschlag-rechner-hell', DESKTOP, 'light', async page => {
    await signIn(page, base, 'konto-optik')
    await page.goto(`${base}/vorschlaege`)
  }],
  ['mcp-2-protokoll-rechner-dunkel', { ...DESKTOP, viewport: { width: 1440, height: 1010 } }, 'dark', async page => {
    await signIn(page, base, 'konto-optik')
    await page.goto(`${base}/agenten`)
  }],
  ['mcp-3-vorschlag-handy-dunkel', PHONE, 'dark', async page => {
    await signIn(page, base, 'konto-optik')
    await page.goto(`${base}/vorschlaege`)
  }],
  ['mcp-4-agenten-handy-hell', PHONE, 'light', async page => {
    await signIn(page, base, 'konto-optik')
    await page.goto(`${base}/agenten`)
  }],
]

/** Ein nachgebautes Eingabefenster. Die Zeilen kommen von echten Programmen, nur der Rahmen ist gezeichnet. */
const terminal = (fontSize: number): string => `<!doctype html><html lang="de"><style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #e8eef0 }
  main { width: min(1180px, calc(100vw - 56px)); height: min(700px, calc(100vh - 56px)); box-sizing: border-box; padding: 34px 40px; border-radius: 18px; background: #131e23; color: #e6eef0; font: ${fontSize}px/1.6 'Cascadia Mono', Consolas, monospace; white-space: pre-wrap; overflow: hidden }
  b { color: #86d2dc; font-weight: 400 } i { color: #f0c777; font-style: normal }
</style><main></main></html>`
const write = (page: Page, text: string, tag: 'span' | 'b' | 'i' = 'span') =>
  page.evaluate(([content, name]) => {
    const line = document.createElement(name ?? 'span')
    line.textContent = `${content}\n`
    document.querySelector('main')?.append(line)
  }, [text, tag] as const)

const writeCommand = (page: Page, args: string[]) => write(page, `> npm run agent -- ${args.map(arg => (arg.includes(' ') ? `"${arg}"` : arg)).join(' ')}`, 'b')

async function runAgent(page: Page, env: Record<string, string>, args: string[], pause: number): Promise<void> {
  const agent = spawn(process.execPath, [join(ROOT, 'agent/cli.ts'), ...args], { cwd: ROOT, env: { ...process.env, ...env } })
  const ended = once(agent, 'exit')
  // Die Ausgabe kommt auf einmal. Zum Mitlesen erscheint sie hier zeilenweise.
  for await (const line of createInterface({ input: agent.stdout })) {
    await write(page, line, /abgewiesen|nicht im Katalog/.test(line) ? 'i' : 'span')
    await wait(pause)
  }
  await ended
}

const openTerminal = async (page: Page, fontSize = 24) => {
  await page.goto('about:blank')
  await page.setContent(terminal(fontSize))
}
const agentEnv = (base: string, key: string) => ({ KATALOG_ADRESSE: `${base}/mcp`, KATALOG_ZUGANG: key })

/** Direkt an der Datenbank, mit dem Zugang des Agenten. Die Antwort kommt wirklich von PostgreSQL. */
async function tryRelease(page: Page, env: Record<string, string>): Promise<void> {
  const sql = `update katalog.part set status = 'freigegeben' where status = 'eingereicht'`
  await write(page, '-- Direkt an der Datenbank, angemeldet als katalog_agent', 'b')
  await wait(700)
  await write(page, `${sql};`)
  await wait(900)
  await write(page, await withClient(env.DATABASE_AGENT_URL ?? '', client => client.query(sql)).then(() => 'UPDATE', (error: Error) => `ERROR:  ${error.message}`), 'i')
}

const openAgents = (base: string) => async (page: Page) => {
  await signIn(page, base, 'konto-optik')
  await page.goto(`${base}/agenten`)
}

/** Der stärkste Ablauf in einer Viertelminute: vorschlagen, entscheiden, und die Datenbank verweigert das Freigeben. */
async function preview(browser: Browser, base: string, env: Record<string, string>): Promise<void> {
  let key = ''
  await record(browser, PREVIEW, 'vorschau.webp', async page => {
    await openAgents(base)(page)
    key = await createKey(page, base, 'Preisabgleich')
    await openTerminal(page, 31)
    // Steht schon da, bevor die Aufnahme beginnt: Das erste Bild soll nicht leer sein.
    await writeCommand(page, ['preise'])
  }, async ({ page, say, pace }) => {
    say('Ein Agent gleicht eine Preisliste mit dem Katalog ab')
    pace(1.8)
    await runAgent(page, agentEnv(base, key), ['preise'], 450)
    pace(1)
    await wait(1100)
    say('Er schlägt nur vor. Ein Mensch sieht Vorher und Nachher')
    await page.goto(`${base}/vorschlaege`)
    await wait(2400)
    await page.getByRole('article', { name: 'Quarzglaslinse 50 mm' }).getByRole('button', { name: /^Übernehmen/ }).click()
    const decided = page.getByRole('region', { name: 'Zuletzt entschieden' })
    await decided.getByText('Übernommen').waitFor()
    await page.mouse.move(560, 30)
    await decided.evaluate(element => element.scrollIntoView({ block: 'end' }))
    say('Übernommen wird mit dem Namen des Menschen')
    await wait(2300)
    say('Freigeben verweigert dem Agenten die Datenbank selbst')
    await openTerminal(page, 31)
    await tryRelease(page, env)
    await wait(2600)
  })
}

const video = (browser: Browser, base: string, env: Record<string, string>) =>
  record(
    browser,
    VIDEO,
    'mcp-ablauf.mp4',
    openAgents(base),
    async ({ page, say }) => {
      say('Ines gibt ihrem Agenten einen eigenen Zugang. Er kann nie mehr als sie')
      await wait(1800)
      await page.getByLabel('Name des Agenten').pressSequentially('Preisabgleich', { delay: 60 })
      await page.getByRole('button', { name: 'Zugang anlegen' }).click()
      const key = (await page.getByTestId('Schlüssel').textContent()) ?? ''
      await wait(3000)

      say('Der Agent gleicht eine Preisliste über MCP mit dem Katalog ab')
      await openTerminal(page)
      await wait(700)
      await writeCommand(page, ['preise'])
      await runAgent(page, agentEnv(base, key), ['preise'], 650)
      await wait(1800)

      // Währenddessen ändert eine Admin das dritte Bauteil, außerhalb des Bildes.
      const other = await (await browser.newContext()).newPage()
      await signIn(other, base, 'konto-admin')
      await other.goto(`${base}/arbeitsbereich`)
      await other.getByRole('link', { name: 'Quarzglaslinse 50 mm' }).click()
      await other.getByRole('link', { name: 'Bearbeiten' }).click()
      await other.getByLabel('Preis in Euro').fill('121')
      await other.getByRole('button', { name: 'Als Entwurf speichern' }).click()
      await other.getByText('121,00 €').waitFor()
      await other.context().close()

      say('Geändert ist noch nichts. Ines sieht Vorher und Nachher und entscheidet')
      await page.goto(`${base}/vorschlaege`)
      await wait(3600)
      await page.getByRole('article', { name: 'Kaltlichtspiegel' }).getByRole('button', { name: /^Übernehmen/ }).click()
      await wait(2200)
      const second = page.getByRole('article', { name: 'Graufilter 10 Prozent' })
      await second.getByLabel('Hinweis an den Agenten (freiwillig)').pressSequentially('Alter Preis gilt bis März.', { delay: 40 })
      await second.getByRole('button', { name: /^Ablehnen/ }).click()
      await wait(1200)
      say('Hat sich ein Bauteil inzwischen geändert, geht der alte Vorschlag nicht mehr durch')
      await page.getByRole('article', { name: 'Quarzglaslinse 50 mm' }).scrollIntoViewIfNeeded()
      await wait(3800)

      if (MODELL_ADRESSE) {
        say('Mit einem Sprachmodell auf dem eigenen Rechner nimmt er auch freie Aufträge an')
        await openTerminal(page)
        const order = ['frage', 'Der Laserspiegel SP-LA-1064 kostet jetzt 127 Euro. Schlage das vor.']
        await writeCommand(page, order)
        await runAgent(page, agentEnv(base, key), order, 500)
        await wait(3000)
      }

      say('Freigeben verweigert ihm die Datenbank selbst, sogar mit beliebigem SQL')
      await openTerminal(page)
      await tryRelease(page, env)
      await wait(3000)

      say('Jeder Aufruf steht im Protokoll, und ein Widerruf gilt sofort')
      await page.goto(`${base}/agenten`)
      await wait(2600)
      await page.getByRole('button', { name: /^Widerrufen/ }).click()
      await wait(900)
      await page.getByRole('alertdialog').getByRole('button', { name: 'Widerrufen' }).click()
      await wait(2800)
    },
  )

// Jeder Teil beginnt mit frischen Daten, sonst stünden Vorschläge vom anderen schon da. Gebaut wird nur einmal.
for (const part of ['video', 'vorschau', 'bilder'] as const) {
  if (only && only !== part) continue
  await withApp('katalog_nachweis', async (browser, base, env) => {
    if (part === 'video') await video(browser, base, env)
    if (part === 'vorschau') await preview(browser, base, env)
    if (part === 'bilder') {
      await fill(browser, base)
      await takePictures(browser, pictures(base))
    }
  })
}
