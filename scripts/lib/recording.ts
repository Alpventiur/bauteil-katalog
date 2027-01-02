import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from '@playwright/test'
import { SAMPLE_ACCOUNTS } from '../../src/lib/sample-accounts.ts'
import { buildApp, ROOT, startApp } from './app.ts'
import { appEnvironment, prepareDatabase } from './database.ts'
import { freePort, startServer } from './postgres.ts'

/** Gemeinsames für die Aufnahmen: Anwendung mit frischer Datenbank starten, Bilder machen, Video mit Bildunterschriften schneiden. */
const TARGET = join(ROOT, 'nachweis')
const FRAMES = join(ROOT, '.local/bilder')

export const nameOf = (id: string) => SAMPLE_ACCOUNTS.find(account => account.id === id)?.name ?? ''
export const wait = (ms: number) => new Promise(done => setTimeout(done, ms))

export async function signIn(page: Page, base: string, id: string): Promise<void> {
  if (!page.url().endsWith('/anmelden')) await page.goto(`${base}/anmelden`)
  await page.getByRole('button', { name: `Anmelden als ${nameOf(id)}` }).click()
  await page.waitForURL(`${base}/`)
}

let isAppBuilt = false

/** Baut die Anwendung (einmal je Aufruf des Skripts), startet sie mit eigener, frischer Datenbank und räumt danach wieder auf. */
export async function withApp(database: string, work: (browser: Browser, base: string, env: Record<string, string>) => Promise<void>): Promise<void> {
  const { server, stop } = await startServer()
  try {
    await prepareDatabase(server, database, { fresh: true })
    const env = appEnvironment(server, database, await freePort(3411))
    const log = join(ROOT, '.local/nachweis.log')
    isAppBuilt ||= await buildApp({ env, log })
    if (!isAppBuilt) throw new Error(`Der Bau ist fehlgeschlagen. Einzelheiten in ${log}`)
    const app = await startApp({ env, log })
    try {
      mkdirSync(TARGET, { recursive: true })
      const browser = await chromium.launch()
      await work(browser, app.url, env)
      await browser.close()
    } finally {
      await app.stop()
    }
  } finally {
    await stop()
  }
}

export const DESKTOP: BrowserContextOptions = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 }
export const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true }
export type Picture = [name: string, options: BrowserContextOptions, colorScheme: 'light' | 'dark', open: (page: Page) => Promise<void>]

export async function takePictures(browser: Browser, pictures: readonly Picture[]): Promise<void> {
  for (const [name, options, colorScheme, open] of pictures) {
    const context = await browser.newContext({ ...options, colorScheme, locale: 'de-DE' })
    const page = await context.newPage()
    await open(page)
    await page.waitForLoadState('networkidle')
    await page.screenshot({ path: join(TARGET, `${name}.png`) })
    await context.close()
  }
}

export interface Scene {
  page: Page
  context: BrowserContext
  /** Bildunterschrift, gilt bis zur nächsten */
  say: (text: string) => void
  /** Ab jetzt so viel schneller zeigen. Gerafft werden nur Wartezeiten, nie Ergebnisse. */
  pace: (factor: number) => void
}
export interface Film {
  size: { width: number; height: number }
  /** Höhe des Streifens unter dem Bild und Schriftgröße darin. Dort verdeckt die Unterschrift nichts. */
  bar: number
  font: number
  fps: number
  encoder: string[]
}
export const VIDEO: Film = { size: { width: 1440, height: 900 }, bar: 80, font: 27, fps: 30, encoder: ['-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-threads', '4', '-crf', '20', '-movflags', '+faststart'] }
/** Die bewegte Vorschau in der README. Bei GitHub ist sie 838 Pixel breit, darum ein schmaleres Fenster und größere Schrift. */
export const PREVIEW: Film = { size: { width: 1100, height: 700 }, bar: 76, font: 33, fps: 12, encoder: ['-c:v', 'libwebp_anim', '-q:v', '82', '-compression_level', '6', '-loop', '0'] }

/** Nimmt auf, was „play“ im Browser tut, und schneidet es mit Bildunterschriften zu einer Datei in nachweis/. */
export async function record(browser: Browser, film: Film, fileName: string, open: (page: Page) => Promise<void>, play: (scene: Scene) => Promise<void>): Promise<void> {
  const { size, bar, font, fps, encoder } = film
  const context = await browser.newContext({ viewport: size, colorScheme: 'light', locale: 'de-DE' })
  const page = await context.newPage()
  rmSync(FRAMES, { recursive: true, force: true })
  mkdirSync(FRAMES, { recursive: true })
  const frames: { file: string; at: number; pace: number }[] = []
  const captions: { text: string; frame: number }[] = []
  let pace = 1

  await open(page)
  await page.waitForLoadState('networkidle')
  await page.screencast.start({
    size,
    quality: 92,
    onFrame: ({ data }) => {
      const file = join(FRAMES, `${String(frames.length).padStart(5, '0')}.jpg`)
      writeFileSync(file, data)
      frames.push({ file, at: performance.now(), pace })
    },
  })
  await page.screencast.showActions({ cursor: 'pointer', duration: 500, style: { title: 'display: none' } })
  await play({ page, context, say: text => void captions.push({ text, frame: frames.length }), pace: factor => void (pace = factor) })
  await page.screencast.stop()
  const end = performance.now()
  await context.close()

  // Jedes Bild bleibt so lange stehen, wie es im Browser zu sehen war, geteilt durch die Raffung.
  const starts = [0]
  const list = frames.flatMap(({ file, at, pace: factor }, index) => {
    const duration = ((frames[index + 1]?.at ?? end) - at) / 1000 / factor
    starts.push((starts.at(-1) ?? 0) + duration)
    return [`file '${file.replaceAll('\\', '/')}'`, `duration ${duration.toFixed(4)}`]
  })
  const total = starts.at(-1) ?? 0
  const listFile = join(FRAMES, 'liste.txt')
  writeFileSync(listFile, [...list, `file '${frames.at(-1)?.file.replaceAll('\\', '/')}'`].join('\n'))
  const texts = captions.map(({ text, frame }, index) => {
    writeFileSync(join(FRAMES, `text${index}.txt`), text)
    const next = captions[index + 1]
    const from = index === 0 ? 0 : (starts[frame] ?? total)
    const to = next ? (starts[next.frame] ?? total) : total + 1
    return `drawtext=fontfile=schrift.ttf:textfile=text${index}.txt:fontsize=${font}:fontcolor=white:x=(w-text_w)/2:y=h-${bar / 2}+${Math.round(font * 0.36)}-ascent:enable='gte(t,${from.toFixed(2)})*lt(t,${to.toFixed(2)})'`
  })
  copyFileSync('C:/Windows/Fonts/segoeuib.ttf', join(FRAMES, 'schrift.ttf'))
  const filter = [`fps=${fps}`, `pad=${size.width}:${size.height + bar}:0:0:color=0x0b5563`, ...texts].join(',')
  const result = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-an', '-vf', filter, '-t', total.toFixed(2), ...encoder, join(TARGET, fileName)], { cwd: FRAMES, stdio: 'inherit' })
  if (result.status !== 0) throw new Error('ffmpeg ist nicht da oder hat abgebrochen')
  rmSync(FRAMES, { recursive: true, force: true })
  console.log(`${fileName}: ${total.toFixed(1)} Sekunden, ${frames.length} Bilder`)
}
