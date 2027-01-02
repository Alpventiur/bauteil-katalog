import 'server-only'
import { implement } from '@orpc/server'
import { apiContract } from '@/lib/api-contract.ts'
import { getAccess } from './access.ts'
import { loadPart, searchParts } from './parts.ts'

/** Dieselben Abfragen und dieselbe Anmeldung wie auf den Seiten. Ohne Sitzung gilt auch hier: Gast. */
const api = implement(apiContract).use(async ({ next }) => next({ context: { access: await getAccess() } }))

export const apiRouter = api.router({
  parts: {
    search: api.parts.search.handler(({ input, context }) => searchParts(context.access, input)),
    get: api.parts.get.handler(async ({ input, context, errors }) => {
      const found = await loadPart(context.access, input.id)
      if (!found) throw errors.NOT_FOUND()
      return found.part
    }),
  },
})
