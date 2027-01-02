import { ChevronDown } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn.ts'

const control =
  'h-11 w-full min-w-0 rounded-lg border border-line-strong bg-raised px-3 text-base text-ink placeholder:text-ink-soft hover:border-ink aria-invalid:border-danger aria-invalid:outline-danger'

export const Input = ({ className, ...props }: ComponentProps<'input'>) => <input className={cn(control, className)} {...props} />

export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => <textarea className={cn(control, 'h-auto min-h-28 py-2.5', className)} {...props} />

/** Die eingebaute Auswahl des Browsers: am Handy, mit Tastatur und Vorleseprogramm verlässlich */
export const Select = ({ className, ...props }: ComponentProps<'select'>) => (
  <span className="relative block">
    <select className={cn(control, 'appearance-none pr-9', className)} {...props} />
    <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-soft" />
  </span>
)

export const Label = ({ className, ...props }: ComponentProps<'label'>) => <label className={cn('block text-sm font-medium', className)} {...props} />

interface FieldProps {
  id: string
  label: string
  hint?: string
  error?: string
  className?: string
  children: (attributes: { id: string; 'aria-invalid': true | undefined; 'aria-describedby': string | undefined }) => ReactNode
}

/** Beschriftung, Feld, Hinweis und Fehler gehören zusammen und sind für Vorleseprogramme verbunden. */
export function Field({ id, label, hint, error, className, children }: FieldProps) {
  const describedBy = [error && `${id}-fehler`, hint && `${id}-hinweis`].filter(Boolean).join(' ') || undefined
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error && (
        <p id={`${id}-fehler`} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hinweis`} className="text-sm text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  )
}
