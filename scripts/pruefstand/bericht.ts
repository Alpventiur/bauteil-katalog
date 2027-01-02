import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from '../lib/app.ts'
import { KIND_LIST, KINDS, type Check, type Kind, type Measure, type Run } from './arten.ts'
import { FAULTS, type Fault } from './fehler.ts'
import type { Finding, Proof } from './selbstbeweis.ts'

/**
 * Der Bericht: eine einzige HTML-Datei ohne Skripte, mit Schrift und Bildern darin. So lässt sie sich verschicken und überall öffnen.
 * Farben und Schrift kommen aus dem Katalog selbst (src/app/globals.css).
 */
export interface Meta {
  commit: string
  date: Date
  machine: string
  seconds: number
  /** Womit Bilder und Tempo verglichen wurden. Ohne Änderung an der Anwendung ist das derselbe Bau, zweimal aufgenommen. */
  reference: { commit: string; isSameBuild: boolean; problem?: string }
}
/** Ein Beispiel aus dem Selbstbeweis, als Daten-Adressen */
export interface Example {
  expected: string
  actual: string
  diff: string
}
export interface Report {
  run: Run
  meta: Meta
  proof: Proof | null
  /** Gehört der Selbstbeweis zu genau diesem Stand? */
  isProofCurrent: boolean
  example: Example | null
}

/** Alles, was über html`…` hineinkommt, ist Text. Nur was selbst aus html`…` stammt, bleibt Auszeichnung. */
class Markup {
  readonly text: string
  constructor(text: string) {
    this.text = text
  }
}
type Value = string | number | Markup | readonly Markup[] | null | undefined | false
const escape = (text: string): string => text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`)
const toText = (value: Value): string =>
  value === null || value === undefined || value === false ? '' : value instanceof Markup ? value.text : typeof value === 'object' ? value.map(({ text }) => text).join('') : escape(String(value))
const html = (parts: TemplateStringsArray, ...values: Value[]): Markup => new Markup(parts.reduce((text, part, index) => text + toText(values[index - 1]) + part))

const number = (value: number, digits = 0): string => value.toLocaleString('de-DE', { maximumFractionDigits: digits })
const NBSP = '\u00a0'
const duration = (ms: number): string => {
  const seconds = Math.round(ms / 1000)
  if (seconds < 1) return `unter 1${NBSP}s`
  return seconds < 60 ? `${seconds}${NBSP}s` : `${Math.floor(seconds / 60)}${NBSP}min ${seconds % 60}${NBSP}s`
}
const date = (value: Date): string => new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Berlin' }).format(value)
const plural = (count: number, one: string, many: string): string => `${number(count)} ${count === 1 ? one : many}`

const ICONS = {
  good: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  bad: '<path d="M7 7l10 10M17 7L7 17"/>',
  look: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/>',
}
type Tone = keyof typeof ICONS
const icon = (tone: Tone): Markup => new Markup(`<svg aria-hidden="true" viewBox="0 0 24 24">${ICONS[tone]}</svg>`)
const badge = (tone: Tone, text: string): Markup => html`<span class="badge ${tone}">${icon(tone)}${text}</span>`

const checksOf = (run: Run, kind: Kind): Check[] => run.checks.filter(check => check.kind === kind)
/** Eine Abweichung im Bild ist noch kein Fehler: Ob sie gewollt ist, entscheidet ein Mensch. */
export const isFailure = ({ kind, ok }: Check): boolean => !ok && kind !== 'bilder'

function verdict(run: Run): { title: string; tone: Tone } {
  const failed = run.checks.filter(isFailure).length
  const changed = run.checks.filter(({ kind, ok }) => kind === 'bilder' && !ok).length
  if (failed > 0) return { title: `${number(failed)} von ${number(run.checks.length)} Prüfungen ${failed === 1 ? 'schlägt' : 'schlagen'} an`, tone: 'bad' }
  if (changed > 0) return { title: `Alles funktioniert, ${plural(changed, 'Ansicht sieht', 'Ansichten sehen')} anders aus`, tone: 'look' }
  return { title: `Alle ${number(run.checks.length)} Prüfungen bestanden`, tone: 'good' }
}

function kindRow(run: Run, kind: Kind): Markup {
  const checks = checksOf(run, kind)
  const failed = checks.filter(({ ok }) => !ok)
  const { label, question, with: tool } = KINDS[kind]
  const state = failed.length === 0 ? badge('good', `${checks.length} bestanden`) : kind === 'bilder' ? badge('look', `${failed.length} von ${checks.length} ansehen`) : badge('bad', `${failed.length} von ${checks.length} ${failed.length === 1 ? 'schlägt' : 'schlagen'} an`)
  return html`<li>
    <details${failed.length > 0 && new Markup(' open')}>
      <summary>
        <span class="what"><b>${label}</b><span>${question}</span></span>
        ${state}
        <span class="time">${duration(run.durations[kind] ?? 0)}</span>
        ${new Markup('<svg aria-hidden="true" class="chevron" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>')}
      </summary>
      <p class="tool">Womit: ${tool}</p>
      <ul class="checks">${checks.map(({ name, ok, ms, message }) => html`<li class="${ok ? 'good' : kind === 'bilder' ? 'look' : 'bad'}">${icon(ok ? 'good' : kind === 'bilder' ? 'look' : 'bad')}<span>${name}${!ok && message && kind !== 'bilder' && html`<pre tabindex="0">${message}</pre>`}</span><span class="time">${ms < 1000 ? `${Math.max(1, Math.round(ms))}${NBSP}ms` : duration(ms)}</span></li>`)}</ul>
    </details>
  </li>`
}

const kindsOf = (finding: Finding): Kind[] => KIND_LIST.filter(kind => finding.found[kind].length > 0)

function faultRow({ title, layer, added }: Fault, finding: Finding): Markup {
  const kinds = kindsOf(finding)
  return html`<tr role="row">
    <th role="rowheader" scope="row">
      <span class="fault">${title}</span>
      <div class="sub"><span>${layer}</span>
      ${kinds.length > 0
        ? html`<details><summary>Welche Prüfung?</summary><ul>${kinds.map(kind => html`<li><b>${KINDS[kind].label}:</b> ${finding.found[kind].slice(0, 3).join('; ')}${finding.found[kind].length > 3 && ` und ${finding.found[kind].length - 3} weitere`}</li>`)}</ul></details>`
        : html`<span class="missed">Keine Art hat ihn bemerkt</span>`}</div>
      ${added && html`<p class="added">${added}</p>`}
    </th>
    ${KIND_LIST.map(kind => {
      const count = finding.found[kind].length
      return html`<td role="cell" class="${count > 0 ? 'hit' : 'none'}"><span class="name">${KINDS[kind].label}</span>${count > 0 ? html`<span class="mark">${icon('good')}</span><span class="sr">bemerkt von ${plural(count, 'Prüfung', 'Prüfungen')}</span>` : html`<span class="dot"></span><span class="sr">nicht bemerkt</span>`}</td>`
    })}
  </tr>`
}

function proofSection({ proof, isProofCurrent, example }: Report): Markup {
  const command = html`<code>npm run pruefstand:beweis</code>`
  const rows = proof ? FAULTS.flatMap(fault => {
    const finding = proof.findings.find(({ id }) => id === fault.id)
    return finding ? [{ fault, finding }] : []
  }) : []
  if (!proof || rows.length === 0) return html`<section aria-labelledby="beweis"><h2 id="beweis">Findet der Prüfstand auch etwas?</h2><p class="lead">Dazu gibt es noch kein Ergebnis. ${command} baut absichtliche Fehler in eine Kopie ein und hält fest, welche Art sie bemerkt.</p></section>`
  const found = rows.filter(({ finding }) => kindsOf(finding).length > 0).length
  const alone = rows.filter(({ finding }) => kindsOf(finding).length === 1).length
  return html`<section aria-labelledby="beweis">
    <h2 id="beweis">Findet der Prüfstand auch etwas?</h2>
    <p class="lead">${plural(rows.length, 'absichtlicher Fehler', 'absichtliche Fehler')}, einer nach dem anderen in eine Wegwerf-Kopie eingebaut. <b>${found === rows.length ? 'Alle' : number(found)} wurden bemerkt</b>, ${number(alone)} davon nur von einer einzigen Art. Deshalb gibt es sieben.</p>
    <table role="table">
      <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Eingebauter Fehler</th>${KIND_LIST.map(kind => html`<th role="columnheader" scope="col">${KINDS[kind].label}</th>`)}</tr></thead>
      <tbody role="rowgroup">${rows.map(({ fault, finding }) => faultRow(fault, finding))}</tbody>
    </table>
    <p class="note">${rows.length < FAULTS.length && `Noch nicht alle ${FAULTS.length} Fehler sind durch. `}Gelaufen am ${date(new Date(proof.date))} auf ${proof.machine}, je Fehler etwa ${duration((rows.reduce((sum, { finding }) => sum + finding.seconds, 0) / rows.length) * 1000)}. Ohne Fehler schlug vorher nichts an. ${isProofCurrent ? 'Anwendung und Prüfungen sind seitdem unverändert.' : html`Seitdem hat sich am Code etwas geändert. Neu mit ${command}.`}</p>
    ${example && html`<figure class="triple">
      ${picture(example.expected, 'Vorlage ohne Fehler', 'Trefferliste, die Preise stehen rechtsbündig unter ihrer Überschrift')}
      ${picture(example.actual, 'Mit eingebautem Fehler', 'Dieselbe Liste, die Preise sind nach links in die Spalte daneben gerutscht')}
      ${picture(example.diff, 'Was der Bildvergleich markiert', 'Dieselbe Liste blass, jeder verschobene Preis ist rot hervorgehoben')}
      <figcaption>Der Fehler im Layout: Alles funktioniert noch, deshalb fällt er nur im Bildvergleich auf.</figcaption>
    </figure>`}
  </section>`
}

const picture = (source: string, title: string, alt: string): Markup => html`<div><img src="${source}" alt="${alt}"><p>${title}</p></div>`
const dataUrl = (path: string | undefined, type = 'image/png'): string => (path && existsSync(path) ? `data:${type};base64,${readFileSync(path).toString('base64')}` : '')

function imageSection({ run, meta: { reference } }: Report): Markup {
  const checks = checksOf(run, 'bilder')
  const changed = checks.filter(({ ok }) => !ok)
  const source = reference.problem ? `Der Stand ${reference.commit} ließ sich nicht aufnehmen, deshalb fehlt eine echte Vorlage. ${reference.problem}` : reference.isSameBuild ? 'An der Anwendung ist seit dem letzten Stand nichts geändert. Vorlage und Vergleich sind deshalb derselbe Bau, zweimal aufgenommen.' : `Die Vorlagen stammen aus dem Stand ${reference.commit} und entstanden in diesem Lauf auf diesem Rechner.`
  return html`<section aria-labelledby="bilder">
    <h2 id="bilder">Sieht etwas anders aus?</h2>
    <p class="lead">${reference.problem ? 'Das ist diesmal nicht geprüft.' : changed.length === 0 ? `Nein. ${checks.length} Ansichten sind Bildpunkt für Bildpunkt gleich.` : `Ja, ${changed.length} von ${checks.length} Ansichten. Ob das gewollt ist, entscheidet ein Mensch.`}</p>
    ${changed.map(({ name, images }) => html`<figure class="triple"><figcaption>${name}</figcaption>${images?.expected && images.actual && images.diff
      ? html`${picture(dataUrl(images.expected), 'Vorlage', `${name}, Vorlage`)}${picture(dataUrl(images.actual), 'Jetzt', `${name}, jetzt`)}${picture(dataUrl(images.diff), 'Unterschied', `${name}, Unterschied rot hervorgehoben`)}`
      : html`<p>Für diese Ansicht gibt es keine Vorlage, oder sie ließ sich nicht aufnehmen.</p>`}</figure>`)}
    <p class="note">${source}</p>
  </section>`
}

function loadSection({ run, meta: { reference } }: Report): Markup {
  const measures = checksOf(run, 'last').flatMap(({ measure }) => (measure ? [measure] : []))
  if (measures.length === 0) return html``
  const ms = (value: number) => `${number(value)}${NBSP}ms`
  const row = ({ name, anzahl, fehler, median, p95, grenze, vorlage, abfragen }: Measure) => html`<tr role="row"><th role="rowheader" scope="row">${name}</th>
    ${([['Abrufe', number(anzahl)], ['Fehler', number(fehler)], ['Mitte', ms(median)], ['Vorlage', vorlage === undefined ? 'keine' : ms(vorlage)], ['95 von 100 unter', ms(p95)], ['Grenze', ms(grenze)], ['Abfragen', number(abfragen)]] as const).map(([label, value]) => html`<td role="cell"><span class="name">${label}</span>${value}</td>`)}</tr>`
  return html`<section aria-labelledby="last">
    <h2 id="last">Bleibt es schnell?</h2>
    <p class="lead">Zehn Leser rufen ohne Pause dieselbe Adresse auf. Gezählt wird, wie lange sie warten.</p>
    <table role="table" class="numbers">
      <thead role="rowgroup"><tr role="row">${['Seite', 'Abrufe', 'Fehler', 'Mitte', 'Vorlage', '95 von 100 unter', 'Grenze', 'Abfragen'].map(label => html`<th role="columnheader" scope="col">${label}</th>`)}</tr></thead>
      <tbody role="rowgroup">${measures.map(row)}</tbody>
    </table>
    <p class="note">Auffällig ist eine Mitte über dem Doppelten der Vorlage${reference.isSameBuild ? '' : ` aus dem Stand ${reference.commit}`}. Abfragen sind Anweisungen an die Datenbank je Aufruf, auffällig sind mehr als fünf zusätzliche. Dazu kommen vier Prüfungen, ob Gleichzeitiges richtig bleibt: Zehn speichern dasselbe Bauteil, ein Agent ruft 80-mal auf einmal, derselbe Vorschlag kommt zehnmal, und dreißig verschiedene kommen zugleich.</p>
  </section>`
}

const LIMITS = [
  'Anwendung, Datenbank und Messung laufen auf einem Rechner, ohne Netz dazwischen. Wie viele Besucher ein echter Server aushält, sagt das nicht.',
  'Geprüft ist in Chromium. Firefox und Safari laufen nicht mit.',
  'axe findet nur einen Teil aller Hürden. Ein Mensch mit Vorleseprogramm findet mehr.',
  'Die absichtlichen Fehler sind selbst gewählt. Dass alle bemerkt werden, heißt nicht, dass jeder denkbare Fehler bemerkt würde.',
]

/** Die Farben stehen nur einmal, im Katalog selbst. */
const tokens = (): string => /:root \{[\s\S]*?\n\}/.exec(readFileSync(join(ROOT, 'src/app/globals.css'), 'utf8'))?.[0] ?? ''
const font = (): string => dataUrl(join(ROOT, 'node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2'), 'font/woff2')

const STYLE = `
* { box-sizing: border-box; margin: 0 }
html { background: var(--ground); color: var(--ink); font: 400 1rem/1.55 'Mona', ui-sans-serif, system-ui, sans-serif; -webkit-text-size-adjust: 100% }
body { max-width: 76rem; margin-inline: auto; padding: 1.25rem 1rem 4rem }
h1, h2 { text-wrap: balance; font-stretch: 112%; font-weight: 640; letter-spacing: -.018em; line-height: 1.1 }
h1 { font-size: clamp(1.75rem, 1.2rem + 2vw, 2.5rem) } h2 { font-size: 1.5rem; font-stretch: 106% }
section { margin-top: 3.25rem }
ul { list-style: none; padding: 0 }
code { font: .92em/1.4 ui-monospace, 'Cascadia Mono', Consolas, monospace; overflow-wrap: anywhere }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; border-radius: 4px }
summary { cursor: pointer }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }
.brand { display: flex; align-items: center; gap: .6rem; font-weight: 600; padding-bottom: 1rem; border-bottom: 1px solid var(--line); margin-bottom: 2rem }
.brand svg { width: 1.5rem; height: 1.25rem } .brand span { color: var(--ink-soft); font-weight: 400 }
.head { display: flex; flex-wrap: wrap; align-items: flex-start; gap: .9rem 1rem }
.head > svg { width: 2.5rem; height: 2.5rem; padding: .45rem; border-radius: 50%; flex: none }
svg { fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round }
.brand svg { stroke: none }
.good > svg, svg.good { color: var(--released) } .bad > svg { color: var(--danger) } .look > svg { color: var(--pending) }
.head.good > svg { background: var(--released-soft) } .head.bad > svg { background: var(--danger-soft) } .head.look > svg { background: var(--pending-soft) }
.meta, .note, .tool { color: var(--ink-soft); font-size: .875rem; line-height: 1.5; max-width: 80ch } .meta { margin-top: .6rem } .note { margin-top: 1rem }
.lead { font-size: 1.125rem; line-height: 1.5; max-width: 66ch; margin-top: .6rem } .lead b { font-weight: 640 }
.badge { display: inline-flex; align-items: center; gap: .35rem; height: 1.75rem; padding: 0 .65rem; border-radius: 1rem; font-size: .875rem; font-weight: 500; white-space: nowrap }
.badge svg { width: 1rem; height: 1rem } .kinds .badge { justify-self: start }
.badge.good { background: var(--released-soft); color: var(--released) } .badge.bad { background: var(--danger-soft); color: var(--danger) } .badge.look { background: var(--pending-soft); color: var(--pending) }
.kinds { margin-top: 1.25rem; border-bottom: 1px solid var(--line) } .kinds > li { border-top: 1px solid var(--line) }
.chevron { width: 1.1rem; height: 1.1rem; color: var(--ink-soft) } details[open] > summary .chevron { transform: rotate(180deg) }
.kinds summary { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: .3rem 1rem; padding: .8rem .25rem; list-style: none }
.kinds summary::-webkit-details-marker { display: none } .kinds summary:hover b { text-decoration: underline; text-underline-offset: 4px }
.what { display: grid; grid-column: 1 / -1 } .what b { font-weight: 620 } .what span { color: var(--ink-soft) }
.time { color: var(--ink-soft); font-size: .875rem; text-align: right; white-space: nowrap }
.tool { padding-inline: .25rem }
.checks { padding: .6rem .25rem 1.25rem } .checks li { display: grid; grid-template-columns: 1.1rem minmax(0, 1fr) auto; gap: .6rem; padding: .3rem 0; font-size: .9375rem; line-height: 1.45 }
.checks svg { width: 1.1rem; height: 1.1rem; margin-top: .15rem }
pre { margin-top: .5rem; padding: .75rem; border-radius: .5rem; background: var(--surface); font: .8125rem/1.5 ui-monospace, 'Cascadia Mono', Consolas, monospace; overflow-x: auto }
table { width: 100%; margin-top: 1.5rem; border-collapse: collapse }
th, td { text-align: left; vertical-align: top; font-weight: 400; padding: .6rem .5rem; border-top: 1px solid var(--line) } tbody tr:last-child > * { border-bottom: 1px solid var(--line) }
thead th { border: 0; padding-block: 0 .5rem; color: var(--ink-soft); font-size: .875rem; font-stretch: 88%; vertical-align: bottom } thead th:first-child, tbody th { padding-left: .25rem }
 .fault { display: block; font-weight: 540; text-wrap: pretty } .sub { display: flex; flex-wrap: wrap; gap: 0 .9rem } .sub > *, .added { font-size: .875rem; line-height: 1.5 } .sub, .added { color: var(--ink-soft) } .sub details[open] { flex-basis: 100% } .missed { color: var(--danger); font-weight: 540 }
tbody summary { color: var(--accent); width: fit-content } tbody details li { margin-top: .35rem; max-width: 62ch; color: var(--ink-soft) } tbody details b { color: var(--ink); font-weight: 540 }
td .name { display: none }
.mark { display: inline-grid; place-items: center; width: 1.75rem; height: 1.75rem; border-radius: .45rem; background: var(--accent); color: var(--accent-ink) } .mark svg { width: 1.1rem; height: 1.1rem; stroke-width: 3 }
.dot { display: block; width: .375rem; height: .375rem; margin: .69rem; border-radius: 50%; background: var(--line-strong) }
.numbers td, .numbers thead th:not(:first-child) { text-align: right } .numbers td { white-space: nowrap }
.triple { display: grid; gap: 1rem 1.25rem; margin-top: 1.75rem } .triple figcaption { grid-column: 1 / -1; color: var(--ink-soft); font-size: .9375rem; max-width: 72ch }
.triple img { display: block; width: 100%; height: auto; border: 1px solid var(--line); border-radius: .5rem; background: #fff } .triple div > p { margin-top: .35rem; font-size: .875rem; font-weight: 540 }
.limits { margin-top: 1rem; max-width: 76ch } .limits li { padding: .5rem 0 .5rem 1.1rem; position: relative } .limits li::before { content: ''; position: absolute; left: 0; top: 1.1rem; width: .4rem; height: .4rem; border-radius: 50%; background: var(--line-strong) }
@media (min-width: 46rem) {
  body { padding: 1.5rem 2rem 5rem }
  .kinds summary { grid-template-columns: minmax(0, 1fr) auto 4.5rem auto } .what { grid-column: auto }
  tbody td:not(:first-child), thead th:not(:first-child) { width: 5.4rem }
  .triple { grid-template-columns: repeat(3, minmax(0, 1fr)) }
}
@media (max-width: 45.99rem) {
  table, tbody, tr, tbody th, td { display: block } thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%) }
  tbody tr { border-top: 1px solid var(--line); padding: .85rem .25rem; display: flex; flex-wrap: wrap; gap: .4rem } tbody tr:last-child { border-bottom: 1px solid var(--line) }
  tbody tr > *, tbody tr:last-child > * { border: 0; padding: 0 } tbody th { flex: 0 0 100% }
  td.none { display: none } td.hit { display: inline-flex; align-items: center; gap: .35rem; height: 1.75rem; padding: 0 .65rem 0 .35rem; border-radius: 1rem; background: var(--accent); color: var(--accent-ink); font-size: .875rem; font-weight: 500 }
  td.hit .name { display: inline } td.hit .mark { width: 1.1rem; height: 1.1rem; background: none }
  .numbers tr { display: grid; grid-template-columns: 1fr 1fr } .numbers tbody th { grid-column: 1 / -1; font-weight: 540 } .numbers td { text-align: left } .numbers td .name { display: block; color: var(--ink-soft); font-size: .875rem }
}
@media print { details { break-inside: avoid } }
`

const LOGO = new Markup('<svg aria-hidden="true" viewBox="0 0 24 20"><rect y="1" width="10" height="4.5" rx="1.5" fill="#4f7dff"/><rect x="5" y="7.75" width="13" height="4.5" rx="1.5" fill="#1fb262"/><rect x="13" y="14.5" width="11" height="4.5" rx="1.5" fill="#ee4a45"/></svg>')

export function renderReport(report: Report): string {
  const { run, meta } = report
  const { title, tone } = verdict(run)
  return html`<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<title>Prüfbericht | Bauteil-Katalog</title>
<style>@font-face { font-family: Mona; src: url(${new Markup(font())}) format('woff2'); font-weight: 200 900; font-stretch: 75% 125% }
${new Markup(tokens() + STYLE)}</style>
</head>
<body>
<header>
  <p class="brand">${LOGO}Bauteil-Katalog <span>Prüfbericht</span></p>
  <div class="head ${tone}">${icon(tone)}<div><h1>${title}</h1>
  <p class="meta">Stand ${meta.commit}, ${date(meta.date)}, in ${duration(meta.seconds * 1000)} auf ${meta.machine}</p></div></div>
</header>
<main>
  <section aria-labelledby="arten">
    <h2 id="arten">Sieben Arten zu prüfen</h2>
    <ul class="kinds">${KIND_LIST.map(kind => kindRow(run, kind))}</ul>
  </section>
  ${proofSection(report)}
  ${imageSection(report)}
  ${loadSection(report)}
  <section aria-labelledby="grenzen">
    <h2 id="grenzen">Was dieser Bericht nicht sagt</h2>
    <ul class="limits">${LIMITS.map(limit => html`<li>${limit}</li>`)}</ul>
  </section>
</main>
</body>
</html>
`.text
}
