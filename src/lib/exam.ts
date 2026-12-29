import type { Bank, Question } from '../types'
import { shuffle } from './utils'

export type ExamCategory = 'term' | 'fill' | 'single' | 'short' | 'comprehensive'

export interface ExamCategoryMeta {
  key: ExamCategory
  label: string
}

export const EXAM_CATEGORIES: ExamCategoryMeta[] = [
  { key: 'term', label: '名词解释' },
  { key: 'fill', label: '填空题' },
  { key: 'single', label: '选择题' },
  { key: 'short', label: '简答和计算题' },
  { key: 'comprehensive', label: '综合题' },
]

export interface ExamBlueprintRow {
  key: ExamCategory
  label: string
  count: number
  score: number
  available: number
}

export interface ExamBlueprintSeed {
  key: ExamCategory
  count: number
  score: number
}

export interface OfficialExamPreset {
  durationMin: number
  rows: ExamBlueprintSeed[]
}

export interface ExamPaperItem {
  id: number
  score: number
  cat: ExamCategory
}

export interface ExamPaper {
  v: 1
  durationMin: number
  blueprint: ExamBlueprintSeed[]
  items: ExamPaperItem[]
}

/** Which exam section a question belongs to. */
export function questionCategory(q: Question): ExamCategory | null {
  if (q.type === 'term') return 'term'
  if (q.type === 'fill') return 'fill'
  if (q.type === 'single' || q.type === 'multiple' || q.type === 'judge') return 'single'
  if (q.type === 'essay') return q.exam_kind === 'comprehensive' ? 'comprehensive' : 'short'
  return null
}

export function countExamCategories(questions: Question[]): Record<ExamCategory, number> {
  const counts: Record<ExamCategory, number> = { term: 0, fill: 0, single: 0, short: 0, comprehensive: 0 }
  for (const q of questions) {
    const c = questionCategory(q)
    if (c) counts[c] += 1
  }
  return counts
}

export function isGeodesyBank(bank: Bank | null): boolean {
  if (!bank) return false
  return /大地测量/.test(`${bank.subject || ''} ${bank.title || ''}`)
}

/** Official exam blueprint: 大地测量学 uses the course standard; other banks get a sensible fallback from available questions. */
export function officialExamPreset(bank: Bank | null, questions: Question[]): OfficialExamPreset {
  if (isGeodesyBank(bank)) {
    return {
      durationMin: 120,
      rows: [
        { key: 'term', count: 5, score: 3 },
        { key: 'fill', count: 15, score: 1 },
        { key: 'single', count: 10, score: 1 },
        { key: 'short', count: 5, score: 7 },
        { key: 'comprehensive', count: 1, score: 25 },
      ],
    }
  }
  const avail = countExamCategories(questions)
  return {
    durationMin: 60,
    rows: [
      { key: 'term', count: Math.min(avail.term, 3), score: 3 },
      { key: 'fill', count: Math.min(avail.fill, 10), score: 2 },
      { key: 'single', count: Math.min(avail.single, 10), score: 2 },
      { key: 'short', count: Math.min(avail.short, 3), score: 6 },
      { key: 'comprehensive', count: Math.min(avail.comprehensive, 1), score: 25 },
    ],
  }
}

export function blueprintRows(bank: Bank | null, questions: Question[]): ExamBlueprintRow[] {
  const preset = officialExamPreset(bank, questions)
  const avail = countExamCategories(questions)
  const byKey = new Map(preset.rows.map((r) => [r.key, r]))
  return EXAM_CATEGORIES.map(({ key, label }) => {
    const seed = byKey.get(key)
    return {
      key,
      label,
      count: Math.min(seed?.count ?? 0, avail[key]),
      score: seed?.score ?? 1,
      available: avail[key],
    }
  })
}

/** Randomly sample questions per section according to the blueprint. */
export function buildExamPaper(
  blueprint: ExamBlueprintSeed[],
  questions: Question[],
  durationMin: number,
): ExamPaper {
  const items: ExamPaperItem[] = []
  for (const { key } of EXAM_CATEGORIES) {
    const row = blueprint.find((r) => r.key === key)
    if (!row || row.count <= 0) continue
    const pool = shuffle(questions.filter((q) => questionCategory(q) === key))
    for (const q of pool.slice(0, row.count)) {
      items.push({ id: q.id, score: Number(row.score) || 0, cat: key })
    }
  }
  return {
    v: 1,
    durationMin,
    blueprint: blueprint.map((r) => ({ ...r })),
    items,
  }
}

export function blueprintTotals(rows: Pick<ExamBlueprintRow, 'count' | 'score'>[]): { count: number; score: number } {
  let count = 0
  let score = 0
  for (const r of rows) {
    const c = Math.max(0, Number(r.count) || 0)
    const s = Math.max(0, Number(r.score) || 0)
    count += c
    score += c * s
  }
  return { count, score: Math.round(score * 100) / 100 }
}

export function formatPoints(n: number): string {
  const v = Math.round((Number(n) || 0) * 10) / 10
  return Number.isInteger(v) ? String(v) : v.toFixed(1)
}

export function formatExamSummary(bank: Bank | null, questions: Question[]): string {
  const preset = officialExamPreset(bank, questions)
  const avail = countExamCategories(questions)
  const rows = blueprintRows(bank, questions)
  const totals = blueprintTotals(rows.map((r) => ({ count: r.count, score: r.score })))
  const isOfficial = isGeodesyBank(bank)
  const parts = rows
    .filter((r) => (isOfficial ? r.count > 0 : r.available > 0 && r.count > 0))
    .map((r) => `${r.label} ${r.count} 题`)
  return `${isOfficial ? '官方标准' : '推荐'} ${preset.durationMin} 分钟 · 满分 ${formatPoints(totals.score)} 分${parts.length ? ' · ' + parts.join(' / ') : ''}` +
    (isOfficial && totals.count !== blueprintTotals(preset.rows).count ? `（题库部分题型不足，当前可组 ${totals.count} 题）` : '')
}
