import type { Question, QuestionStat, QuestionType } from '../types'

export interface BankSummary {
  answered: number
  correct: number
  wrong: number
  starred: number
  wrongNow: number
  mastered: number
  accuracy: number
}

export function summarizeStats(stats: QuestionStat[], bankId: number): BankSummary {
  let answered = 0
  let correct = 0
  let wrong = 0
  let starred = 0
  let wrongNow = 0
  let mastered = 0
  for (const s of stats) {
    if (s.bank_id !== bankId) continue
    if (s.starred) starred++
    if (s.correct_count + s.wrong_count > 0) {
      answered++
      correct += s.correct_count
      wrong += s.wrong_count
      if (s.last_result === true) mastered++
      if (s.last_result === false) wrongNow++
    }
  }
  return {
    answered,
    correct,
    wrong,
    starred,
    wrongNow,
    mastered,
    accuracy: percent(correct, correct + wrong),
  }
}

export function studyStreak(sessions: Array<{ created_at: string }>): number {
  const days = new Set<string>()
  for (const s of sessions) {
    const d = new Date(s.created_at)
    days.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`)
  }
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
  const cursor = new Date()
  cursor.setHours(12, 0, 0, 0)
  if (!days.has(key(cursor))) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (days.has(key(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function startOfToday(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const m = Math.floor(s / 60)
  if (m >= 60) return `${Math.floor(m / 60)} 小时 ${m % 60} 分`
  if (m > 0) return `${m} 分 ${s % 60} 秒`
  return `${s} 秒`
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  const now = new Date()
  const sameYear = d.getFullYear() === now.getFullYear()
  const md = `${d.getMonth() + 1}月${d.getDate()}日`
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (d.toDateString() === now.toDateString()) return `今天 ${hm}`
  const y = new Date(now)
  y.setDate(now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return `昨天 ${hm}`
  return sameYear ? `${md} ${hm}` : `${d.getFullYear()}年${md}`
}

export const TYPE_LABEL: Record<QuestionType, string> = {
  single: '单选题',
  multiple: '多选题',
  judge: '判断题',
  fill: '填空题',
  term: '名词解释',
  essay: '大题',
}

export const TYPE_COLOR: Record<QuestionType, string> = {
  single: 'var(--blue)',
  multiple: 'var(--purple)',
  judge: 'var(--teal)',
  fill: 'var(--orange)',
  term: 'var(--brown)',
  essay: 'var(--pink)',
}

export const ALL_TYPES: QuestionType[] = ['single', 'multiple', 'judge', 'fill', 'term', 'essay']

/** 主观题（名词解释、大题）：不用输入，点开答案后自评。 */
export function isSubjectiveType(t: QuestionType): boolean {
  return t === 'essay' || t === 'term'
}

export const MODE_LABEL: Record<string, string> = {
  order: '顺序练习',
  random: '随机练习',
  wrong: '错题重练',
  star: '收藏练习',
  exam: '模拟考试',
  study: '背题模式',
}

const SUBJECT_COLORS = [
  'var(--blue)',
  'var(--indigo)',
  'var(--purple)',
  'var(--pink)',
  'var(--orange)',
  'var(--green)',
  'var(--teal)',
]
const SUBJECT_KEYWORDS: Array<[RegExp, string]> = [
  [/英语|English|四六级|雅思|托福/i, 'var(--blue)'],
  [/数学|高数|线代|概率|微积分/, 'var(--indigo)'],
  [/政治|思政|马原|毛概|近代史|法律|法学/, 'var(--red)'],
  [/物理|力学|电磁/, 'var(--orange)'],
  [/化学|生物|医学|药学/, 'var(--green)'],
  [/计算机|编程|代码|数据结构|算法|网络|软件/, 'var(--teal)'],
  [/历史|文学|语文|哲学/, 'var(--brown)'],
  [/经济|金融|管理|会计|财务/, 'var(--purple)'],
]

export function subjectColor(text: string): string {
  for (const [re, color] of SUBJECT_KEYWORDS) {
    if (re.test(text)) return color
  }
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0
  return SUBJECT_COLORS[h % SUBJECT_COLORS.length]
}

export function subjectGlyph(subject: string | null | undefined, title: string): string {
  const src = (subject || title || '题').trim()
  return src.slice(0, 1).toUpperCase()
}

/* ============ Answer normalization ============ */

const CN_DIGIT: Record<string, string> = {
  零: '0',
  〇: '0',
  一: '1',
  二: '2',
  两: '2',
  三: '3',
  四: '4',
  五: '5',
  六: '6',
  七: '7',
  八: '8',
  九: '9',
}
const CN_UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000 }

function cnIntegerToNumber(s: string): number | null {
  let total = 0
  let section = 0
  let number = 0
  let hasNumber = false
  for (const ch of s) {
    if (ch in CN_DIGIT) {
      number = Number(CN_DIGIT[ch])
      hasNumber = true
    } else if (ch in CN_UNIT) {
      if (!hasNumber) number = 1
      section += number * CN_UNIT[ch]
      number = 0
      hasNumber = false
    } else if (ch === '万') {
      total += (section + number) * 10000
      section = 0
      number = 0
      hasNumber = false
    } else {
      return null
    }
  }
  return total + section + number
}

/** "一" → "1", "十二" → "12", "三点一四" → "3.14"; returns null when the text is not purely a Chinese numeral. */
export function chineseNumeralToDigits(s: string): string | null {
  if (!s) return null
  if (!/^[零〇一二两三四五六七八九十百千万点]+$/.test(s)) return null
  const [intPart, fracPart] = s.split('点')
  let intStr = ''
  if (intPart) {
    const n = cnIntegerToNumber(intPart)
    if (n === null) return null
    intStr = String(n)
  }
  if (s.includes('点')) {
    let frac = ''
    for (const ch of fracPart || '') {
      if (ch in CN_DIGIT) frac += CN_DIGIT[ch]
      else return null
    }
    return `${intStr || '0'}.${frac}`
  }
  return intStr
}

export function normalizeAnswer(s: string): string {
  let t = String(s ?? '')
    // full-width characters → half-width
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[，。；;、,.]+$/g, '')

  const cn = chineseNumeralToDigits(t)
  if (cn !== null) t = cn

  // numeric equivalence: ".5" == "0.5", "1.0" == "1"
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) {
    const n = Number(t)
    if (!Number.isNaN(n)) t = String(n)
  }
  return t
}

/* ============ Fill-in-the-blank helpers ============ */

/** Returns acceptable-answer groups, one group per blank. Legacy rows store accepted answers for a single blank in `answer`. */
export function fillGroups(q: Pick<Question, 'answer' | 'answer_groups'>): string[][] {
  const g = q.answer_groups
  if (Array.isArray(g) && g.length > 0 && g.every((x) => Array.isArray(x))) {
    return g.map((arr) => (arr as unknown[]).map((x) => String(x ?? '').trim()).filter(Boolean))
  }
  const ans = Array.isArray(q.answer) ? q.answer : []
  return ans.length ? [ans] : []
}

export function fillBlankCount(q: Pick<Question, 'answer' | 'answer_groups'>): number {
  return Math.max(1, fillGroups(q).length)
}

/* ============ Grading ============ */

export function gradeQuestion(
  q: Question,
  response: string[] | string,
  self?: boolean | null,
): boolean | null {
  const ans = Array.isArray(q.answer) ? q.answer : []
  if (q.type === 'essay' || q.type === 'term') return typeof self === 'boolean' ? self : null

  if (q.type === 'fill') {
    const groups = fillGroups(q)
    if (!groups.length) return null
    const inputs: string[] = Array.isArray(response)
      ? (response as unknown[]).map((v) => String(v ?? ''))
      : [String(response ?? '')]
    const user = Array.from({ length: groups.length }, (_, i) => inputs[i] ?? '')
    if (user.every((v) => !v.trim())) return false
    const match = (input: string, group: string[]) => {
      const v = normalizeAnswer(input)
      if (!v) return false
      return group.some((g) => normalizeAnswer(g) === v)
    }
    if (q.fill_mode === 'any_order' && groups.length > 1) {
      // Each blank written by the user must match a distinct blank's accepted answers, in any order.
      const owner: Array<number | undefined> = new Array(groups.length)
      const tryAssign = (i: number, seen: boolean[]): boolean => {
        for (let j = 0; j < groups.length; j++) {
          if (seen[j] || !match(user[i], groups[j] ?? [])) continue
          seen[j] = true
          if (owner[j] === undefined || tryAssign(owner[j] as number, seen)) {
            owner[j] = i
            return true
          }
        }
        return false
      }
      for (let i = 0; i < user.length; i++) {
        if (!tryAssign(i, new Array(groups.length).fill(false))) return false
      }
      return true
    }
    return user.every((v, i) => match(v, groups[i] ?? []))
  }

  if (!ans.length) return null
  if (q.type === 'single' || q.type === 'judge') {
    return Array.isArray(response) && response.length === 1 && response[0] === ans[0]
  }
  if (q.type === 'multiple') {
    const r = Array.isArray(response) ? [...response].sort() : []
    const a = [...ans].sort()
    return r.length === a.length && r.every((v, i) => v === a[i])
  }
  return null
}

function formatGroup(group: string[]): string {
  if (!group.length) return '（无）'
  return group.length > 1 ? `${group[0]}（或：${group.slice(1).join('、')}）` : group[0]
}

export function answerText(q: Question): string {
  if (q.type === 'fill') {
    const groups = fillGroups(q)
    if (!groups.length) return '暂无答案'
    if (groups.length === 1) return formatGroup(groups[0])
    const lines = groups.map((g, i) => `第${i + 1}空：${formatGroup(g)}`).join('\n')
    return q.fill_mode === 'any_order' ? `${lines}\n（各空答案顺序可互换）` : lines
  }
  const ans = q.answer ?? []
  if (!ans.length) return '暂无答案'
  if (q.type === 'judge') return ans[0] === 'T' ? '正确' : '错误'
  if (q.type === 'single' || q.type === 'multiple') return ans.join('、')
  return ans.join('\n')
}

export function responseText(q: Question, response: string[] | string): string {
  if (q.type === 'fill') {
    const arr = Array.isArray(response)
      ? (response as unknown[]).map((v) => String(v ?? '').trim())
      : [String(response ?? '').trim()]
    const filled = arr.some((v) => v !== '')
    if (!filled) return '未作答'
    const n = Math.max(fillBlankCount(q), arr.length)
    const parts = Array.from({ length: n }, (_, i) => arr[i] || '（未填）')
    return parts.length > 1 ? parts.map((p, i) => `第${i + 1}空：${p}`).join('；') : parts[0]
  }
  if (Array.isArray(response)) {
    if (!response.length) return '未作答'
    if (q.type === 'judge') return response[0] === 'T' ? '正确' : '错误'
    return response.join('、')
  }
  return response && response.trim() ? response.trim() : '未作答'
}

/** Key used to detect duplicate questions when appending a new document to an existing bank. */
export function stemKey(stem: string): string {
  return normalizeAnswer(stem).replace(/[（）()【】\[\]{}？?！!：:；;、,，。.．\s'"]/g, '')
}

export function displayName(user?: { name?: string; phone?: string } | null): string {
  if (!user) return '同学'
  if (user.name) return user.name
  if (user.phone) return `同学${user.phone.slice(-4)}`
  return '同学'
}

/** Reject blank, too long, or auto-generated default names (同学 / 微信用户 / 用户1234 ...). */
export function isValidNickname(name?: string | null): boolean {
  const n = (name || '').trim()
  if (n.length < 1 || n.length > 20) return false
  if (n === '同学' || n === '微信用户' || n === '用户' || n === '新用户' || n === '匿名用户' || n === '未命名') return false
  if (/^(同学|微信用户|用户|新用户|匿名用户|未命名)[\s_-]*\d*$/.test(n)) return false
  return true
}

/** Name shown publicly (comments, shared banks). Never derives from phone digits. */
export function publicName(user?: { name?: string } | null): string {
  const n = user?.name?.trim()
  return n ? n.slice(0, 24) : '同学'
}

export function userSubtitle(user?: { phone?: string; provider?: string } | null): string {
  if (!user) return ''
  if (user.phone) return `手机号尾号 ${user.phone.slice(-4)}`
  return '已登录'
}

const DAILY_LINES = [
  '今天也要稳稳拿分',
  '把错题变成送分题',
  '今天多刷一题，考场上少慌一分',
  '稳住节奏，分数自然来',
  '每刷一题，离目标更近一步',
  '认真刷题的人运气不会差',
  '今天的努力，是明天的底气',
  '别急着赶路，先把题吃透',
  '错题本厚一点，考试就稳一点',
  '每天进步一点，积累会很惊人',
  '状态在线，刷题正好',
  '把会的题做对，就是胜利',
  '少刷手机，多刷两道题',
  '坚持打卡，成绩会说话',
  '今天也要对自己的分数负责',
]

/** One encouraging line per day, stable across reloads on the same day. */
export function dailyMotivation(date = new Date()): string {
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return DAILY_LINES[h % DAILY_LINES.length]
}

export function greeting(date = new Date()): string {
  const h = date.getHours()
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

export function percent(correct: number, total: number): number {
  if (!total) return 0
  return Math.round((correct / total) * 100)
}

export function scoreTone(acc: number): 'good' | 'mid' | 'low' {
  if (acc >= 80) return 'good'
  if (acc >= 60) return 'mid'
  return 'low'
}

export function extractJsonObject(raw: string): Record<string, unknown> {
  let s = raw.trim()
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  const tryParse = (t: string) => {
    try {
      return JSON.parse(t) as unknown
    } catch {
      return null
    }
  }
  let v = tryParse(s)
  if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
  const first = s.indexOf('{')
  const last = s.lastIndexOf('}')
  if (first >= 0 && last > first) {
    v = tryParse(s.slice(first, last + 1))
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
  }
  const af = s.indexOf('[')
  const al = s.lastIndexOf(']')
  if (af >= 0 && al > af) {
    v = tryParse(s.slice(af, al + 1))
    if (Array.isArray(v)) return { questions: v }
  }
  throw new Error('AI 返回内容无法解析为题目，请重试')
}

/** Human-friendly "X 分钟/小时/天前有同学学习过" for the study pulse. */
export function studyGapText(minutes: number | null | undefined): string {
  const m = typeof minutes === 'number' && minutes >= 0 ? Math.floor(minutes) : 1
  if (m < 60) return `${Math.max(1, m)} 分钟前有同学学习过`
  const hours = Math.floor(m / 60)
  if (hours < 24) return `${hours} 小时前有同学学习过`
  return `${Math.floor(hours / 24)} 天前有同学学习过`
}
