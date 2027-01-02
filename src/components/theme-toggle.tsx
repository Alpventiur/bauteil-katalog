'use client'

import { SunMoon } from 'lucide-react'
import { Button } from './ui/button.tsx'

/** Ohne eigene Wahl gilt die Einstellung des Geräts. Die Wahl steht in einem Cookie, damit der Server gleich richtig zeichnet. */
export function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement
    const isDark = root.dataset.theme ? root.dataset.theme === 'dunkel' : window.matchMedia('(prefers-color-scheme: dark)').matches
    const next = isDark ? 'hell' : 'dunkel'
    root.dataset.theme = next
    document.cookie = `farben=${next}; path=/; max-age=31536000; samesite=lax`
  }
  return (
    <Button variant="quiet" size="icon" onClick={toggle} aria-label="Zwischen heller und dunkler Darstellung wechseln" title="Hell oder dunkel">
      <SunMoon aria-hidden />
    </Button>
  )
}
