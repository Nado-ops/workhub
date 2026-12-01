import { useEffect, useState } from 'react'

/**
 * Light / dark mode.
 * - 'auto' follows the computer or phone setting.
 * - The choice is saved in this browser (localStorage), so it stays after a refresh.
 * - The small script in index.html applies it before the page draws, so there is no white flash.
 */
export type ThemeChoice = 'light' | 'dark' | 'auto'

const KEY = 'wh-theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')

function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch {
    return 'auto' // storage can be blocked (e.g. private mode) — just follow the device
  }
}

/** Puts or removes the "dark" class on <html>; index.css swaps all colours from that. */
function apply(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'auto' && media().matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(readChoice)

  useEffect(() => {
    apply(choice)
    try {
      if (choice === 'auto') localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, choice)
    } catch { /* ignore */ }

    // In 'auto', follow the device when it switches (e.g. at sunset).
    if (choice !== 'auto') return
    const m = media()
    const onChange = () => apply('auto')
    m.addEventListener('change', onChange)
    return () => m.removeEventListener('change', onChange)
  }, [choice])

  return { choice, setChoice }
}
