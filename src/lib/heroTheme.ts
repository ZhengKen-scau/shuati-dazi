export type HeroPalette = 'blue' | 'mint' | 'sunset' | 'sakura' | 'forest' | 'ink' | 'tea'
export type HeroPreference = 'default' | 'random' | HeroPalette
export type AppearanceMode = 'light' | 'dark' | 'eye'

export interface HeroPaletteOption {
  id: HeroPalette
  name: string
  swatch: string
  eyeSwatch: string
  eyeHint?: boolean
}

export interface HeroState {
  pref: HeroPreference
  random: HeroPalette
}

export const HERO_PALETTES: HeroPaletteOption[] = [
  {
    id: 'blue',
    name: '星海蓝',
    swatch: 'linear-gradient(135deg, #0a84ff, #3d6bff 48%, #6c5ce7)',
    eyeSwatch: 'linear-gradient(135deg, #3c776f, #346e7c 48%, #56657a)',
  },
  {
    id: 'mint',
    name: '薄荷青',
    swatch: 'linear-gradient(135deg, #059c94, #0b7cc4 48%, #2b55d8)',
    eyeSwatch: 'linear-gradient(135deg, #3a7b6f, #35707b 48%, #466480)',
  },
  {
    id: 'sunset',
    name: '落日橙',
    swatch: 'linear-gradient(135deg, #e8631f, #e04562 48%, #9b2d87)',
    eyeSwatch: 'linear-gradient(135deg, #b06136, #a54c57 48%, #7d425d)',
  },
  {
    id: 'sakura',
    name: '樱霞粉',
    swatch: 'linear-gradient(135deg, #e64b87, #a84bd4 48%, #5b4be0)',
    eyeSwatch: 'linear-gradient(135deg, #a25570, #8b5683 48%, #64517c)',
  },
  {
    id: 'forest',
    name: '松屿绿',
    swatch: 'linear-gradient(135deg, #0b8a5f, #0b6f6f 48%, #14557f)',
    eyeSwatch: 'linear-gradient(135deg, #3c6f56, #366668 48%, #38596d)',
  },
  {
    id: 'ink',
    name: '暮夜蓝',
    swatch: 'linear-gradient(135deg, #142f6e, #2b3a9e 48%, #4f2f8f)',
    eyeSwatch: 'linear-gradient(135deg, #2e3d50, #38405d 48%, #453a59)',
  },
  {
    id: 'tea',
    name: '暖茶',
    swatch: 'linear-gradient(135deg, #9a5a3e, #a56449 48%, #784759)',
    eyeSwatch: 'linear-gradient(135deg, #9a5a3e, #a56449 48%, #784759)',
    eyeHint: true,
  },
]

const STORAGE_KEY = 'st_hero_palette'
const LAST_RANDOM_KEY = 'st_hero_last_random'

function isPalette(value: string | null): value is HeroPalette {
  return HERO_PALETTES.some((p) => p.id === value)
}

export function defaultHeroPalette(mode: AppearanceMode): HeroPalette {
  if (mode === 'eye') return 'tea'
  if (mode === 'dark') return 'ink'
  return 'blue'
}

export function readHeroPreference(): HeroPreference {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'default' || saved === 'random' || isPalette(saved)) return saved
  } catch {
    /* storage may be blocked */
  }
  return 'default'
}

export function saveHeroPreference(pref: HeroPreference) {
  try {
    localStorage.setItem(STORAGE_KEY, pref)
  } catch {
    /* storage may be blocked */
  }
}

export function rollRandomPalette(exclude?: HeroPalette): HeroPalette {
  const pool = exclude ? HERO_PALETTES.filter((p) => p.id !== exclude) : HERO_PALETTES
  const picked = pool[Math.floor(Math.random() * pool.length)]?.id ?? 'blue'
  try {
    sessionStorage.setItem(LAST_RANDOM_KEY, picked)
  } catch {
    /* ignore */
  }
  return picked
}

export function loadHeroState(): HeroState {
  const pref = readHeroPreference()
  if (pref !== 'random') return { pref, random: 'blue' }
  let last: HeroPalette | undefined
  try {
    const saved = sessionStorage.getItem(LAST_RANDOM_KEY)
    if (isPalette(saved)) last = saved
  } catch {
    /* ignore */
  }
  return { pref, random: rollRandomPalette(last) }
}

export function resolveHeroPalette(state: HeroState, mode: AppearanceMode): HeroPalette {
  if (state.pref === 'default') return defaultHeroPalette(mode)
  if (state.pref === 'random') return state.random
  return state.pref
}

export function heroPaletteById(id: HeroPalette): HeroPaletteOption {
  return HERO_PALETTES.find((p) => p.id === id) ?? HERO_PALETTES[0]
}
