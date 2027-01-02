import { oc } from '@orpc/contract'
import { z } from 'zod'
import { CATEGORY_KEYS } from './categories.ts'
import { STATUSES } from './roles.ts'

/**
 * Vertrag der lesenden Schnittstelle: Adressen, Eingaben und Antworten mit Typen.
 * Server und Browser benutzen dieselbe Datei. Ändert sich ein Feld, meldet TypeScript jede Stelle, die nicht mehr passt.
 */
const partSummary = z.object({
  id: z.number().int(),
  articleNumber: z.string(),
  name: z.string(),
  category: z.enum(CATEGORY_KEYS),
  manufacturer: z.string(),
  workgroup: z.string(),
  status: z.enum(STATUSES),
  wavelengthMin: z.number().nullable(),
  wavelengthMax: z.number().nullable(),
  priceCents: z.number().int(),
  specs: z.record(z.string(), z.number()),
})

export const apiContract = {
  parts: {
    search: oc
      .route({ method: 'GET', path: '/bauteile', summary: 'Bauteile suchen' })
      .input(z.object({ q: z.string().max(80).default(''), limit: z.coerce.number().int().min(1).max(50).default(20) }))
      .output(z.array(partSummary)),
    get: oc
      .route({ method: 'GET', path: '/bauteile/{id}', summary: 'Ein Bauteil lesen' })
      .input(z.object({ id: z.coerce.number().int().positive().max(2 ** 31 - 1) }))
      .errors({ NOT_FOUND: { message: 'Dieses Bauteil gibt es nicht, oder es ist nicht freigegeben.' } })
      .output(partSummary),
  },
}
