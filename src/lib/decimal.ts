/**
 * Liest eine Zahl, wie sie jemand eintippt: „12“, „12,5“ oder „12.5“. Alles andere ergibt NaN.
 * Number() allein nähme auch „1e3“, „0x10“ oder „Infinity“ an, und das meint in einem Preisfeld niemand.
 */
export const parseDecimal = (text: string): number => {
  const trimmed = text.trim()
  return /^-?\d+([.,]\d+)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : Number.NaN
}
