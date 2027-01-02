import { createORPCClient } from '@orpc/client'
import type { ContractRouterClient } from '@orpc/contract'
import { OpenAPILink } from '@orpc/openapi-client/fetch'
import { apiContract } from './api-contract.ts'

/** Zugriff auf die Schnittstelle aus dem Browser, mit vollständigen Typen aus dem Vertrag */
export const api: ContractRouterClient<typeof apiContract> = createORPCClient(new OpenAPILink(apiContract, { url: () => `${window.location.origin}/api/v1` }))
