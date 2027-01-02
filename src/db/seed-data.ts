import type { CategoryKey, Specs } from '../lib/categories.ts'
import type { Status } from '../lib/roles.ts'

/** Mitgelieferte Beispieldaten, auch Hersteller, Nummern und Preise. Die Größenordnungen sind so gewählt, dass sie zueinander passen. */
export const MANUFACTURERS = [
  { slug: 'quarzhain', name: 'Quarzhain' },
  { slug: 'linsental', name: 'Linsental' },
  { slug: 'brechwerk', name: 'Brechwerk' },
  { slug: 'sperrschicht', name: 'Sperrschicht' },
  { slug: 'dotierwerk', name: 'Dotierwerk' },
  { slug: 'rauscharm', name: 'Rauscharm' },
] as const

type ManufacturerSlug = (typeof MANUFACTURERS)[number]['slug']

export interface SeedPart {
  category: CategoryKey
  articleNumber: string
  name: string
  manufacturer: ManufacturerSlug
  wavelength: readonly [number, number] | null
  price: number
  temperature: readonly [number, number]
  specs: Specs
  description: string
  status: Status
}

type Row = readonly [
  articleNumber: string, name: string, manufacturer: ManufacturerSlug, wavelength: readonly [number, number] | null, price: number,
  temperature: readonly [number, number], specs: readonly [number, number, number], description: string, status?: Status,
]

const rows = (category: CategoryKey, keys: readonly [string, string, string], list: readonly Row[]): SeedPart[] =>
  list.map(([articleNumber, name, manufacturer, wavelength, price, temperature, values, description, status = 'freigegeben']) => ({
    category, articleNumber, name, manufacturer, wavelength, price, temperature, description, status,
    specs: Object.fromEntries(keys.map((key, index) => [key, values[index] ?? 0])),
  }))

export const OPTIK: readonly SeedPart[] = [
  ...rows('linse', ['brennweite', 'durchmesser', 'reflexion'], [
    ['LI-PK-025-VIS', 'Plankonvexlinse 25 mm', 'linsental', [400, 700], 24.5, [-20, 80], [25, 12.7, 0.4], 'Bündelt paralleles Licht auf kurzem Weg. Entspiegelt für den sichtbaren Bereich.'],
    ['LI-PK-050-VIS', 'Plankonvexlinse 50 mm', 'linsental', [400, 700], 27, [-20, 80], [50, 25.4, 0.4], 'Allzwecklinse für Aufbauten auf der optischen Bank.'],
    ['LI-PK-100-NIR', 'Plankonvexlinse 100 mm', 'linsental', [650, 1050], 29.5, [-20, 80], [100, 25.4, 0.5], 'Entspiegelt für das nahe Infrarot, passend zu Quellen bei 785 und 850 nm.'],
    ['LI-PK-200-IR', 'Plankonvexlinse 200 mm', 'quarzhain', [1050, 1700], 38, [-20, 80], [200, 25.4, 0.5], 'Lange Brennweite für Strahlwege in der Nachrichtentechnik.'],
    ['LI-BK-075-VIS', 'Bikonvexlinse 75 mm', 'linsental', [400, 700], 28, [-20, 80], [75, 25.4, 0.4], 'Beidseitig gewölbt, geeignet für Abbildungen nahe 1 zu 1.'],
    ['LI-AS-008-NIR', 'Asphäre 8 mm', 'brechwerk', [600, 1050], 89, [-40, 85], [8, 9.9, 0.25], 'Macht aus dem stark geöffneten Strahl einer Laserdiode ein paralleles Bündel.'],
    ['LI-AC-150-VIS', 'Achromat 150 mm', 'brechwerk', [400, 700], 74, [-20, 70], [150, 25.4, 0.35], 'Zwei verkittete Gläser halten Farbsäume klein.'],
    ['LI-AC-080-NIR', 'Achromat 80 mm', 'brechwerk', [650, 1050], 82, [-20, 70], [80, 25.4, 0.4], 'Farbkorrigiert für das nahe Infrarot.', 'eingereicht'],
    ['LI-QG-050-UV', 'Quarzglaslinse 50 mm', 'quarzhain', [245, 400], 118, [-40, 120], [50, 25.4, 0.5], 'Quarzglas lässt ultraviolettes Licht durch, das normales Glas schluckt.', 'entwurf'],
    ['LI-ZY-060-VIS', 'Zylinderlinse 60 mm', 'brechwerk', [400, 700], 66, [-20, 80], [60, 20, 0.45], 'Bündelt nur in einer Richtung und formt aus einem Punkt eine Linie.'],
  ]),
  ...rows('filter', ['halbwertsbreite', 'transmission', 'durchmesser'], [
    ['FI-BP-405-10', 'Bandpass 405 nm, schmal', 'quarzhain', [400, 410], 142, [-20, 70], [10, 92, 25.4], 'Lässt nur Violett durch, zum Beispiel für Anregung bei Fluoreszenz.'],
    ['FI-BP-532-10', 'Bandpass 532 nm, schmal', 'quarzhain', [527, 537], 134, [-20, 70], [10, 95, 25.4], 'Trennt grünes Laserlicht vom Raumlicht.'],
    ['FI-BP-633-10', 'Bandpass 633 nm, schmal', 'quarzhain', [628, 638], 134, [-20, 70], [10, 94, 25.4], 'Für rote Laser rund um 633 nm.'],
    ['FI-BP-850-10', 'Bandpass 850 nm, schmal', 'quarzhain', [845, 855], 138, [-20, 70], [10, 95, 25.4], 'Hält Sonnenlicht von einem Empfänger bei 850 nm fern.'],
    ['FI-BP-850-40', 'Bandpass 850 nm, breit', 'brechwerk', [830, 870], 96, [-20, 70], [40, 93, 25.4], 'Breiter Durchlass, verzeiht wandernde Wellenlängen bei Wärme.'],
    ['FI-LP-800', 'Langpass ab 800 nm', 'brechwerk', [800, 1700], 78, [-20, 70], [900, 90, 25.4], 'Sperrt sichtbares Licht und lässt Infrarot durch.'],
    ['FI-KP-700', 'Kurzpass bis 700 nm', 'brechwerk', [400, 700], 78, [-20, 70], [300, 91, 25.4], 'Hält Infrarot von Kameras fern.'],
    ['FI-BP-1550-12', 'Bandpass 1550 nm', 'quarzhain', [1544, 1556], 189, [-20, 70], [12, 90, 25.4], 'Für Strecken der optischen Nachrichtentechnik.'],
    ['FI-ND-10', 'Graufilter 10 Prozent', 'linsental', [400, 700], 42, [-20, 80], [300, 10, 25.4], 'Schwächt sichtbares Licht gleichmäßig auf ein Zehntel.', 'entwurf'],
    ['FI-BP-940-50', 'Bandpass 940 nm, breit', 'brechwerk', [915, 965], 92, [-20, 70], [50, 92, 25.4], 'Passend zu Infrarotquellen bei 940 nm.', 'eingereicht'],
  ]),
  ...rows('spiegel', ['reflexionsgrad', 'durchmesser', 'dicke'], [
    ['SP-AL-025', 'Aluminiumspiegel, geschützt', 'linsental', [450, 2000], 39, [-40, 90], [90, 25.4, 6], 'Günstiger Spiegel für fast den ganzen Bereich.'],
    ['SP-AL-025-UV', 'Aluminiumspiegel für UV', 'quarzhain', [250, 450], 68, [-40, 90], [90, 25.4, 6], 'Schutzschicht für ultraviolettes Licht ausgelegt.'],
    ['SP-AG-025', 'Silberspiegel, geschützt', 'linsental', [450, 2000], 52, [-40, 90], [97.5, 25.4, 6], 'Hohe Reflexion vom sichtbaren Licht bis ins Infrarot.'],
    ['SP-AU-025', 'Goldspiegel, geschützt', 'linsental', [800, 2000], 71, [-40, 90], [98, 25.4, 6], 'Erste Wahl für Infrarot, für sichtbares Licht ungeeignet.'],
    ['SP-DI-025-VIS', 'Dielektrischer Spiegel, sichtbar', 'quarzhain', [400, 750], 84, [-20, 80], [99, 25.4, 6], 'Schichtstapel statt Metall, deshalb kaum Verluste.'],
    ['SP-DI-025-NIR', 'Dielektrischer Spiegel, Nahinfrarot', 'quarzhain', [750, 1100], 84, [-20, 80], [99.2, 25.4, 6], 'Für Laser zwischen 780 und 1064 nm.'],
    ['SP-DI-025-IR', 'Dielektrischer Spiegel, Infrarot', 'quarzhain', [1280, 1600], 92, [-20, 80], [99.3, 25.4, 6], 'Deckt die üblichen Bänder der Nachrichtentechnik ab.'],
    ['SP-LA-532', 'Laserspiegel 532 nm', 'brechwerk', [522, 542], 126, [-20, 80], [99.9, 25.4, 6.35], 'Hält hohe Leistung bei 532 nm aus.'],
    ['SP-LA-1064', 'Laserspiegel 1064 nm', 'brechwerk', [1030, 1090], 131, [-20, 80], [99.9, 25.4, 6.35], 'Hält hohe Leistung bei 1064 nm aus.', 'entwurf'],
    ['SP-KL-050', 'Kaltlichtspiegel', 'brechwerk', [400, 690], 58, [-20, 200], [95, 50, 3.3], 'Wirft sichtbares Licht zurück und lässt Wärme durch.', 'entwurf'],
  ]),
]

export const ELEKTRONIK: readonly SeedPart[] = [
  ...rows('fotodiode', ['empfindlichkeit', 'flaeche', 'anstiegszeit'], [
    ['PD-SI-001', 'Silizium-Fotodiode 1 mm²', 'sperrschicht', [350, 1100], 14.9, [-40, 100], [0.62, 1, 5], 'Schnelle Allzweckdiode für sichtbares Licht und nahes Infrarot.'],
    ['PD-SI-013', 'Silizium-Fotodiode 13 mm²', 'sperrschicht', [350, 1100], 32, [-40, 100], [0.65, 13, 40], 'Größere Fläche, leichter zu treffen.'],
    ['PD-SI-100', 'Silizium-Fotodiode 100 mm²', 'sperrschicht', [400, 1100], 74, [-20, 70], [0.62, 100, 250], 'Für schwaches, ungebündeltes Licht.'],
    ['PD-UV-006', 'UV-Fotodiode 6 mm²', 'dotierwerk', [200, 1100], 58, [-20, 80], [0.5, 6, 30], 'Mit Quarzfenster, misst bis 200 nm hinunter.'],
    ['PD-BL-007', 'Blauverstärkte Fotodiode', 'dotierwerk', [320, 1000], 27.5, [-40, 85], [0.55, 7.5, 20], 'Höheres Signal bei blauem Licht als übliche Siliziumdioden.'],
    ['PD-IG-0070', 'InGaAs-Fotodiode, schnell', 'dotierwerk', [900, 1700], 96, [-40, 85], [0.95, 0.07, 0.3], 'Kleine Fläche für hohe Datenraten bei 1310 und 1550 nm.'],
    ['PD-IG-0785', 'InGaAs-Fotodiode 1 mm', 'dotierwerk', [900, 1700], 148, [-40, 85], [1, 0.785, 2], 'Guter Mittelweg aus Fläche und Tempo im Infrarot.'],
    ['PD-AV-0196', 'Avalanche-Fotodiode', 'sperrschicht', [400, 1000], 119, [-20, 70], [50, 0.196, 0.6], 'Verstärkt schon im Bauteil, braucht dafür eine hohe Sperrspannung.'],
    ['PD-GE-020', 'Germanium-Fotodiode', 'dotierwerk', [800, 1800], 164, [-40, 60], [0.85, 19.6, 500], 'Große Fläche im Infrarot, dafür langsam.', 'entwurf'],
    ['PD-TF-007', 'Fotodiode mit Tageslichtfilter', 'sperrschicht', [780, 1100], 6.8, [-40, 100], [0.6, 7, 20], 'Dunkles Gehäuse hält sichtbares Licht ab.', 'eingereicht'],
  ]),
  ...rows('laserdiode', ['leistung', 'schwellstrom', 'betriebsstrom'], [
    ['LD-405-020', 'Laserdiode 405 nm, 20 mW', 'dotierwerk', [400, 410], 46, [-10, 70], [20, 25, 45], 'Violett, für Belichtung und Fluoreszenz.'],
    ['LD-450-080', 'Laserdiode 450 nm, 80 mW', 'dotierwerk', [440, 460], 52, [-20, 70], [80, 22, 75], 'Blau, für Anzeigen und Messtechnik.'],
    ['LD-520-050', 'Laserdiode 520 nm, 50 mW', 'dotierwerk', [510, 530], 88, [-20, 60], [50, 45, 120], 'Grün direkt aus dem Halbleiter, ohne Frequenzverdopplung.'],
    ['LD-638-030', 'Laserdiode 638 nm, 30 mW', 'sperrschicht', [633, 643], 29, [-10, 60], [30, 45, 85], 'Gut sichtbares Rot für Ausrichthilfen.'],
    ['LD-660-100', 'Laserdiode 660 nm, 100 mW', 'sperrschicht', [655, 665], 34, [-10, 70], [100, 60, 170], 'Dunkles Rot mit hoher Leistung.'],
    ['LD-785-050', 'Laserdiode 785 nm, 50 mW', 'sperrschicht', [780, 790], 41, [-10, 60], [50, 35, 95], 'Übliche Quelle für Raman-Messungen.'],
    ['LD-850-030', 'Laserdiode 850 nm, 30 mW', 'sperrschicht', [845, 855], 37, [-20, 70], [30, 8, 40], 'Niedriger Schwellstrom, gut für batteriebetriebene Sensoren.'],
    ['LD-940-200', 'Laserdiode 940 nm, 200 mW', 'sperrschicht', [930, 950], 49, [-40, 85], [200, 30, 230], 'Für Abstandsmessung, da Sonnenlicht bei 940 nm schwächer ist.'],
    ['LD-1310-010', 'Laserdiode 1310 nm, 10 mW', 'dotierwerk', [1290, 1330], 97, [-40, 85], [10, 10, 35], 'Für Glasfaserstrecken mittlerer Länge.'],
    ['LD-1550-005', 'Laserdiode 1550 nm, 5 mW', 'dotierwerk', [1530, 1570], 129, [-40, 85], [5, 10, 40], 'Für lange Glasfaserstrecken mit wenig Dämpfung.', 'entwurf'],
  ]),
  ...rows('verstaerker', ['bandbreite', 'rauschen', 'versorgung'], [
    ['VK-TI-0010', 'Transimpedanzverstärker 10 MHz', 'rauscharm', null, 7.4, [-40, 125], [10, 4.5, 5.5], 'Macht aus dem Strom einer Fotodiode eine Spannung.'],
    ['VK-TI-0200', 'Transimpedanzverstärker 200 MHz', 'rauscharm', null, 12.8, [-40, 125], [200, 3, 5.5], 'Für schnelle Fotodioden mit kleiner Fläche.'],
    ['VK-TI-1500', 'Transimpedanzverstärker 1,5 GHz', 'rauscharm', null, 24.5, [-40, 85], [1500, 0.9, 3.6], 'Für Abstandsmessung mit kurzen Lichtpulsen.'],
    ['VK-OP-0001', 'Präzisionsverstärker', 'rauscharm', null, 5.2, [-40, 125], [1, 8, 36], 'Kaum Drift, für langsame und genaue Messungen.'],
    ['VK-OP-0010', 'Rauscharmer Operationsverstärker', 'rauscharm', null, 4.6, [-40, 125], [10, 3, 36], 'Solide Wahl für Sensorsignale und Ton.'],
    ['VK-OP-0055', 'Operationsverstärker 1,1 nV', 'rauscharm', null, 9.9, [-40, 85], [55, 1.1, 36], 'Sehr leise, dafür höherer Eigenverbrauch.'],
    ['VK-OP-LP', 'Stromsparender Verstärker', 'sperrschicht', null, 1.35, [-40, 125], [0.01, 165, 5.5], 'Läuft jahrelang an einer Knopfzelle, ist aber langsam.'],
    ['VK-IN-0001', 'Instrumentenverstärker', 'rauscharm', null, 8.7, [-40, 125], [1, 7, 36], 'Misst kleine Unterschiede zwischen zwei Leitungen.', 'eingereicht'],
    ['VK-BG-1000', 'Begrenzerverstärker 1 GHz', 'sperrschicht', null, 11.2, [-40, 85], [1000, 2.5, 3.6], 'Formt aus schwankenden Pulsen saubere Flanken.', 'entwurf'],
    ['VK-LG-0004', 'Logarithmischer Verstärker', 'rauscharm', null, 18.9, [-40, 85], [4, 5, 12], 'Bildet sechs Größenordnungen Licht auf eine Spannung ab.', 'entwurf'],
  ]),
]
