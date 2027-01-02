import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { ROOT } from '../lib/app.ts'

/**
 * Wegwerf-Kopien des Projekts außerhalb des Arbeitsordners. Dort entstehen Vorlagen aus einem früheren Stand, und dort werden Fehler eingebaut.
 * Die Pakete sind feste Verknüpfungen auf dieselben Dateien: Das kostet keinen Platz, und Löschen entfernt nur die Verknüpfung.
 */
const git = (...args: string[]) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true })

export const currentCommit = (): string => git('rev-parse', '--short', 'HEAD').stdout.trim() || 'ohne Git'
export const resolveRef = (ref: string): string | null => git('rev-parse', '--verify', '--quiet', '--short', `${ref}^{commit}`).stdout.trim() || null

/** Was das Aussehen und das Verhalten der Anwendung bestimmt */
const APP_PATHS = ['src', 'drizzle', 'next.config.ts', 'postcss.config.mjs', 'package-lock.json']
/** Hat sich gegenüber diesem Stand etwas geändert, das man sehen könnte? */
export const isAppChanged = (ref: string): boolean =>
  git('diff', '--quiet', ref, '--', ...APP_PATHS).status !== 0 || git('ls-files', '--others', '--exclude-standard', '--', ...APP_PATHS).stdout.trim() !== ''

/** Alle Dateien des Projekts, auch noch nicht eingetragene. Bilder und Umgebungsdateien braucht eine Kopie nicht. */
export const projectFiles = (): string[] =>
  git('ls-files', '-z', '--cached', '--others', '--exclude-standard').stdout.split('\0').filter(file => file && !file.startsWith('nachweis/') && !file.startsWith('.env') && existsSync(join(ROOT, file)))

function link(from: string, to: string): void {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const [source, target] = [join(from, entry.name), join(to, entry.name)]
    if (entry.isDirectory()) link(source, target)
    else if (entry.isSymbolicLink()) cpSync(source, target, { verbatimSymlinks: true })
    else linkSync(source, target)
  }
}

function provideModules(folder: string): void {
  const [source, target, marker] = [join(ROOT, 'node_modules'), join(folder, 'node_modules'), join(folder, '.pakete')]
  const lock = readFileSync(join(ROOT, 'package-lock.json'), 'utf8')
  if (existsSync(target) && existsSync(marker) && readFileSync(marker, 'utf8') === lock) return
  rmSync(marker, { force: true })
  rmSync(target, { recursive: true, force: true })
  try {
    link(source, target)
  } catch {
    // Anderes Laufwerk: Dann eben richtig kopieren.
    rmSync(target, { recursive: true, force: true })
    cpSync(source, target, { recursive: true, verbatimSymlinks: true })
  }
  writeFileSync(marker, lock)
}

/** Legt die Kopie an: den jetzigen Arbeitsstand oder einen früheren aus dem Git. Pakete und fertiger Bau vom letzten Mal bleiben liegen, das spart Zeit. */
export function createCopy(purpose: 'vorlage' | 'beweis', ref?: string): string {
  const folder = join(tmpdir(), `bauteil-katalog-${purpose}`)
  mkdirSync(folder, { recursive: true })
  for (const name of readdirSync(folder)) if (!['node_modules', '.pakete', '.next'].includes(name)) rmSync(join(folder, name), { recursive: true, force: true })
  if (ref) {
    const archive = 'stand.tar'
    if (git('archive', '--format=tar', `--output=${join(folder, archive)}`, ref, '--', '.', ':(exclude)nachweis', ':(exclude).env*').status !== 0) throw new Error(`Den Stand ${ref} gibt es im Git nicht`)
    if (spawnSync('tar', ['-xf', archive], { cwd: folder, windowsHide: true }).status !== 0) throw new Error('tar fehlt oder hat abgebrochen')
    rmSync(join(folder, archive))
  } else {
    for (const file of projectFiles()) {
      mkdirSync(dirname(join(folder, file)), { recursive: true })
      copyFileSync(join(ROOT, file), join(folder, file))
    }
  }
  provideModules(folder)
  return folder
}
