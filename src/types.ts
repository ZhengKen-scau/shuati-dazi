export type QuestionType = 'single' | 'multiple' | 'judge' | 'fill' | 'term' | 'essay'

export interface Option {
  key: string
  text: string
}

export interface Question {
  id: number
  bank_id: number
  order_index: number
  type: QuestionType
  stem: string
  options: Option[]
  answer: string[]
  explanation: string | null
  image_key?: string | null
  /** Repeatedly tested / high-frequency question. */
  is_hot?: boolean | null
  /** For essay questions in exam grouping: short answer/calculation vs comprehensive. */
  exam_kind?: 'short' | 'comprehensive' | null
  /** For fill questions: one array of acceptable answers per blank. */
  answer_groups?: string[][] | null
  /** For fill questions: 'ordered' (blank order matters) or 'any_order' (blanks can be matched in any order). */
  fill_mode?: 'ordered' | 'any_order' | string | null
}

export interface ParsedQuestion {
  type: QuestionType
  stem: string
  options: Option[]
  answer: string[]
  explanation: string
  image?: string
  is_hot?: boolean
  exam_kind?: 'short' | 'comprehensive'
  answer_groups?: string[][]
  fill_mode?: 'ordered' | 'any_order'
}

export interface Bank {
  id: number
  owner_id: string
  owner_name: string | null
  title: string
  subject: string | null
  source_name: string | null
  question_count: number
  is_public: boolean
  shared_at: string | null
  author_name: string | null
  images?: Record<string, string>
  created_at: string
  updated_at: string
}

export interface CommentRow {
  id: number
  bank_id: number
  parent_id: number | null
  owner_id: string
  author_name: string | null
  content: string
  created_at: string
  pinned: boolean
  likes: number
}

export interface GlobalCommentRow {
  id: number
  parent_id: number | null
  owner_id: string
  author_name: string | null
  content: string
  created_at: string
  pinned: boolean
  likes: number
}

export interface AdminRow {
  owner_id: string
  display_name: string | null
  created_at: string
}

export interface QuestionStat {
  question_id: number
  bank_id: number
  correct_count: number
  wrong_count: number
  starred: boolean
  last_result: boolean | null
}

export interface AdminAnswerRow {
  question_id: number | null
  stem: string | null
  correct: boolean | null
  created_at: string
}

export interface LoginEventRow {
  id: number
  owner_id: string
  author_name: string | null
  created_at: string
}

export interface AnswerEventRow {
  id: number
  owner_id: string
  question_id: number | null
  bank_id: number | null
  correct: boolean | null
  created_at: string
}

export interface PracticeSession {
  id: number
  bank_id: number | null
  bank_title: string | null
  mode: string
  total: number
  correct: number
  duration_sec: number
  created_at: string
}

export interface MaterialRow {
  id: number
  owner_id: string
  uploader_name: string | null
  title: string
  description: string | null
  category: string
  subject: string | null
  file_path: string
  file_name: string
  file_size: number
  mime_type: string | null
  file_ext: string | null
  download_count: number
  created_at: string
}

export interface StudyPulse {
  learners_total: number
  online_now: number
  active_today: number
  answered_today: number
  last_seen_minutes: number
}

export type PracticeMode = 'order' | 'random' | 'wrong' | 'star' | 'exam' | 'study'

export type Route =
  | { name: 'home' }
  | { name: 'banks'; filter?: 'all' | 'shared' | 'mine' | 'favorite' }
  | { name: 'upload'; query: Record<string, string> }
  | { name: 'profile' }
  | { name: 'bank'; id: number }
  | { name: 'practice'; id: number; query: Record<string, string> }
  | { name: 'discuss'; bankId?: number; threadId?: number }
  | { name: 'profileEdit'; field: 'avatar' | 'nickname' }
  | { name: 'profileEdit'; field: 'avatar' | 'nickname' }
  | { name: 'records' }
  | { name: 'materials' }
  | { name: 'adminLogins' }
