import { defineConfig } from 'drizzle-kit'

// Vergleicht die Tabellen im Code mit dem letzten Stand in drizzle/ und schreibt daraus die nächste SQL-Datei.
export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/db/schema.ts', './src/db/auth-schema.ts', './src/db/agent-schema.ts'],
  out: './drizzle',
})
