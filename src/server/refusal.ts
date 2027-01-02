/**
 * Eine erwartete Absage mit einer Meldung, die der Aufrufer lesen soll. Wird sie in einer Transaktion geworfen, ist alles darin zurückgenommen.
 * Alles andere, was geworfen wird, ist eine Störung und gelangt nicht im Wortlaut nach außen.
 */
export class Refusal extends Error {}
