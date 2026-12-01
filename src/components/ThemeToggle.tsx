import { useTheme, type ThemeChoice } from '../lib/theme'

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'auto', label: 'Auto' },
]

/** Apple-style segmented control: Light | Dark | Auto. */
export default function ThemeToggle({ className = '' }: { className?: string }) {
  const { choice, setChoice } = useTheme()
  return (
    <div role="radiogroup" aria-label="Appearance" className={`flex rounded-lg bg-hover p-0.5 ${className}`}>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={choice === o.value}
          onClick={() => setChoice(o.value)}
          className={`flex-1 cursor-pointer rounded-md px-2.5 py-1 text-xs ${
            choice === o.value ? 'bg-panel font-semibold text-text shadow-sm' : 'text-muted hover:text-text'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
