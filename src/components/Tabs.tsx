// A row of tabs with optional counts, used on several pages.
export default function Tabs<T extends string>({
  tabs, value, onChange,
}: {
  tabs: { key: T; label: string; count?: number | string }[]
  value: T
  onChange: (key: T) => void
}) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1.5 border-b border-white/[0.06] px-4 py-3">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={`h-9 cursor-pointer rounded-full px-4 text-sm transition-colors ${value === t.key ? 'bg-gradient-to-b from-[#F8B2DD] to-accent font-semibold text-accent-ink shadow-[0_6px_16px_-8px_var(--color-accent)]' : 'text-muted hover:bg-white/[0.05] hover:text-text'}`}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 rounded-full bg-black/15 px-1.5 py-0.5 text-[11px]">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}
