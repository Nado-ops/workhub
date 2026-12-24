import { createContext, useContext } from 'react'

/** What a client calls its places (clients.site_word, migration 040). */
export interface SiteWord { one: string; many: string; add: string }

export const SITE_WORDS: Record<string, SiteWord> = {
  campus: { one: 'campus', many: 'campuses', add: 'a campus' },
  school: { one: 'school', many: 'schools', add: 'a school' },
  shop: { one: 'shop', many: 'shops', add: 'a shop' },
  branch: { one: 'branch', many: 'branches', add: 'a branch' },
  office: { one: 'office', many: 'offices', add: 'an office' },
  site: { one: 'site', many: 'sites', add: 'a site' },
}
export const siteWord = (key: string | null | undefined): SiteWord => SITE_WORDS[key ?? 'campus'] ?? SITE_WORDS.campus
export const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

/** The client page sets this once, so everything on it uses the client's own word. */
export const SiteWordContext = createContext<SiteWord>(SITE_WORDS.campus)
export const useSiteWord = () => useContext(SiteWordContext)
