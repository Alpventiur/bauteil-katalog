import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // Next.js legt sonst beim Entwickeln von selbst eine Datei AGENTS.md an.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Nur für das Dockerfile: ein kleines Paket mit allem, was der Server wirklich braucht.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  // Liegt der Ordner in einem größeren Projekt, sucht Next.js die Wurzel ohne diese Angabe weiter oben.
  turbopack: { root: import.meta.dirname },
  headers: async () => [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    },
  ],
}

export default config
