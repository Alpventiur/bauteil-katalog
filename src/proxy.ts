import { NextResponse, type NextRequest } from 'next/server'

/**
 * Setzt je Aufruf eine frische Content-Security-Policy. Der Browser führt nur Skripte mit der Zufallszahl dieser Antwort aus,
 * eingeschleuste Skripte laufen nicht. Die Prüfung von Rechten gehört nicht hierher, sondern an die Daten.
 */
export function proxy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const isDevelopment = process.env.NODE_ENV === 'development'
  const policy = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? ` 'unsafe-eval'` : ''}`,
    // Die Lage der Balken im Spektrum steht als style-Attribut im HTML.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ')
  const headers = new Headers(request.headers)
  headers.set('Content-Security-Policy', policy)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', policy)
  return response
}

// Gilt auch unter /api: Eine Adresse, die es dort nicht gibt, liefert eine gewöhnliche Fehlerseite. Bei JSON stört die Kopfzeile nicht.
export const config = { matcher: [{ source: '/((?!_next/static|_next/image|favicon.ico|icon.svg).*)', missing: [{ type: 'header', key: 'next-router-prefetch' }] }] }
