'use client'

import { useSyncExternalStore } from 'react'

/**
 * Sagt Meldungen für Vorleseprogramme an. Nach „Einreichen“ oder „Freigeben“ verschwindet das Formular, und eine Meldung darin mit ihm.
 * Diese Stelle sitzt im Gerüst der Seite und bleibt stehen. „aria-live“ steht eigens dabei: Daran erkennt Radix, dass sie auch bei offenem Dialog hörbar bleibt.
 */
let message = ''
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function announce(next: string): void {
  message = next
  for (const listener of listeners) listener()
}

export function Announcer() {
  const text = useSyncExternalStore(subscribe, () => message, () => '')
  return (
    <p role="status" aria-live="polite" className="sr-only">
      {text}
    </p>
  )
}
