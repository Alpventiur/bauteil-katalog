/** Die Auswahl für den Vergleich. Sie steht als „auswahl=3,14“ in der Adresse und wandert so von Seite zu Seite mit. */
export const MAX_COMPARE = 4

/** Adressen kann jeder von Hand ändern: Was keine Nummer eines Bauteils sein kann, fällt weg. */
export const parseSelection = (values: readonly string[]): number[] =>
  [...new Set(values.map(Number))].filter(id => Number.isInteger(id) && id > 0 && id < 2 ** 31).slice(0, MAX_COMPARE)

export const toggleCompare = (ids: readonly number[], id: number): number[] => (ids.includes(id) ? ids.filter(other => other !== id) : [...ids, id].slice(0, MAX_COMPARE))

export const withSelection = (path: string, ids: readonly number[]): string => (ids.length > 0 ? `${path}?auswahl=${ids.join(',')}` : path)
