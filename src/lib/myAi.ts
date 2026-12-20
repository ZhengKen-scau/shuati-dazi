export interface PersonalAi {
  baseUrl: string
  apiKey: string
  model: string
}

const STORAGE_KEY = 'st_my_ai_v1'

export function normalizeBaseUrl(url: string): string {
  return url
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/+$/, '')
}

/** Personal AI settings live only in this browser's localStorage; they are never sent to our server or database. */
export function loadMyAi(): PersonalAi | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const cfg = JSON.parse(raw) as Partial<PersonalAi>
    const baseUrl = normalizeBaseUrl(String(cfg.baseUrl || ''))
    const apiKey = String(cfg.apiKey || '').trim()
    const model = String(cfg.model || '').trim()
    if (!/^https?:\/\//i.test(baseUrl) || !apiKey || !model) return null
    return { baseUrl, apiKey, model }
  } catch {
    return null
  }
}

export function saveMyAi(cfg: PersonalAi): PersonalAi {
  const clean: PersonalAi = {
    baseUrl: normalizeBaseUrl(cfg.baseUrl),
    apiKey: cfg.apiKey.trim(),
    model: cfg.model.trim(),
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clean))
  return clean
}

export function clearMyAi(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

export function validateMyAi(cfg: PersonalAi): string {
  if (!/^https?:\/\/[^\s]+$/i.test(normalizeBaseUrl(cfg.baseUrl))) return '请填写正确的接口地址，例如 https://api.deepseek.com/v1'
  if (!cfg.apiKey.trim()) return '请填写你的 API Key'
  if (!cfg.model.trim()) return '请填写模型名称，例如 deepseek-chat'
  return ''
}
