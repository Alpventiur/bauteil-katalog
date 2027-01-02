import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { ROOT } from '../lib/app.ts'
import type { Check, Kind } from './arten.ts'
import type { Example } from './bericht.ts'

/** Ein Ausschnitt aus dem Bildvergleich des Selbstbeweises, klein genug für den Bericht. Zuschneiden und Umwandeln übernimmt der Browser. */
export const EXAMPLE = { fault: 'verschoben', view: 'Katalog am Rechner', kind: 'bilder' satisfies Kind, area: { x: 808, y: 676, width: 448, height: 350 } }
const PARTS = ['expected', 'actual', 'diff'] as const
const fileOf = (part: (typeof PARTS)[number]): string => join(ROOT, `nachweis/selbstbeweis-${{ expected: 'vorlage', actual: 'fehler', diff: 'unterschied' }[part]}.webp`)

export async function saveExample({ images }: Check): Promise<void> {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    for (const part of PARTS) {
      const source = images?.[part]
      if (!source) return
      const url = await page.evaluate(async ({ data, area }) => {
        const image = new Image()
        image.src = `data:image/png;base64,${data}`
        await image.decode()
        const canvas = Object.assign(document.createElement('canvas'), { width: area.width, height: area.height })
        canvas.getContext('2d')?.drawImage(image, -area.x, -area.y)
        return canvas.toDataURL('image/webp', 0.86)
      }, { data: readFileSync(source).toString('base64'), area: EXAMPLE.area })
      writeFileSync(fileOf(part), Buffer.from(url.split(',')[1] ?? '', 'base64'))
    }
  } finally {
    await browser.close()
  }
}

export function readExample(): Example | null {
  const [expected, actual, diff] = PARTS.map(part => (existsSync(fileOf(part)) ? `data:image/webp;base64,${readFileSync(fileOf(part)).toString('base64')}` : ''))
  return expected && actual && diff ? { expected, actual, diff } : null
}
