export interface AppProfile {
  display_name: string
  avatar_url: string | null
}

let cachedAvatar: string | null = null

export function setCachedProfile(p: AppProfile): void {
  cachedAvatar = p.avatar_url || null
  try {
    localStorage.setItem('st_profile', JSON.stringify(p))
  } catch {
    /* ignore */
  }
}

export function getCachedAvatar(): string | null {
  if (cachedAvatar) return cachedAvatar
  try {
    const raw = localStorage.getItem('st_profile')
    if (raw) {
      const p = JSON.parse(raw) as AppProfile
      cachedAvatar = p.avatar_url || null
    }
  } catch {
    /* ignore */
  }
  return cachedAvatar
}
