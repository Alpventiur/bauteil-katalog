import { Button } from './ui/button.tsx'

/** Der Inhalt beider Fehlerseiten: src/app/error.tsx (Fehler in einer Seite) und src/app/global-error.tsx (Fehler im Rahmen). */
export function ErrorMessage({ retry }: { retry: () => void }) {
  return (
    <div className="py-16">
      <h1 className="text-3xl">Das hat nicht geklappt</h1>
      <p className="mt-3 max-w-[56ch] text-lg text-ink-soft">Meist ist die Datenbank nicht erreichbar. Läuft sie, hilft ein zweiter Versuch.</p>
      <Button className="mt-6" onClick={() => retry()}>
        Noch einmal versuchen
      </Button>
    </div>
  )
}
