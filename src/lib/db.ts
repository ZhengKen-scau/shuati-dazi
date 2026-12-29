import { cloud } from '../cloud'
import type {
  AdminRow,
  GlobalCommentRow,
  Bank,
  CommentRow,
  ParsedQuestion,
  PracticeSession,
  Question,
  QuestionStat,
  StudyPulse,
  MaterialRow,
} from '../types'

// The SDK's database facade is untyped without a generated schema; rows are cast at the boundary.
const db = cloud.database as any

const BANK_LIST_COLUMNS =
  'id, owner_id, owner_name, title, subject, source_name, question_count, is_public, shared_at, author_name, created_at, updated_at'

function must<T>(res: { data: T | null; error: any }): T {
  if (res.error) throw res.error
  return res.data as T
}

export function dbMessage(err: any): string {
  const code = String(err?.code ?? '')
  if (code === '42P01') return '数据表尚未初始化，请联系应用管理员'
  if (code === '42501') return '没有权限执行此操作，请确认已登录或联系管理员'
  if (code === '23505') return '记录已存在，请勿重复提交'
  const msg = String(err?.message ?? '')
  if (/jwt|token|unauthor|not authenticated|login/i.test(msg)) return '登录状态已失效，请重新登录'
  if (/fetch|network|Failed to/i.test(msg)) return '网络连接失败，请检查网络后重试'
  return msg || '操作失败，请稍后重试'
}

/* ---------------- Banks ---------------- */

/** Only banks created by this user (RLS also allows public banks and admins to read more, so filter explicitly). */
export async function listMyBanks(ownerId: string): Promise<Bank[]> {
  const res = await db
    .from('banks')
    .select(BANK_LIST_COLUMNS)
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })
  return (must(res) ?? []) as Bank[]
}

/** Every bank visible to an admin (RLS lets admins read all rows). */
export async function listAllBanks(): Promise<Bank[]> {
  const res = await db.from('banks').select(BANK_LIST_COLUMNS).order('created_at', { ascending: false })
  return (must(res) ?? []) as Bank[]
}

/** Banks shared to everyone. */
export async function listPublicBanks(): Promise<Bank[]> {
  const res = await db
    .from('banks')
    .select(BANK_LIST_COLUMNS)
    .eq('is_public', true)
    .order('shared_at', { ascending: false })
  return (must(res) ?? []) as Bank[]
}

export async function getBank(id: number): Promise<Bank | null> {
  const res = await db.from('banks').select('*').eq('id', id).maybeSingle()
  return must(res)
}

export async function getQuestions(bankId: number): Promise<Question[]> {
  const res = await db
    .from('questions')
    .select('id, bank_id, order_index, type, stem, options, answer, explanation, image_key, answer_groups, fill_mode, is_hot, exam_kind')
    .eq('bank_id', bankId)
    .order('order_index', { ascending: true })
  return (must(res) ?? []) as Question[]
}

function questionRow(q: ParsedQuestion, bankId: number, orderIndex: number, imageKey: string | null) {
  return {
    bank_id: bankId,
    order_index: orderIndex,
    type: q.type,
    stem: q.stem,
    options: q.options,
    answer: q.answer,
    explanation: q.explanation || null,
    image_key: imageKey,
    answer_groups: q.type === 'fill' && q.answer_groups ? q.answer_groups : null,
    fill_mode: q.type === 'fill' ? q.fill_mode || 'ordered' : null,
    is_hot: !!q.is_hot,
    exam_kind: q.type === 'essay' ? (q.exam_kind === 'comprehensive' ? 'comprehensive' : 'short') : null,
  }
}

export async function createBankWithQuestions(
  meta: {
    title: string
    subject: string | null
    sourceName: string | null
    ownerName: string | null
    authorName: string | null
    isPublic: boolean
    images: Record<string, string>
  },
  questions: ParsedQuestion[],
): Promise<Bank> {
  const created = must(
    await db
      .from('banks')
      .insert({
        title: meta.title,
        subject: meta.subject,
        source_name: meta.sourceName,
        owner_name: meta.ownerName,
        author_name: meta.authorName,
        is_public: meta.isPublic,
        shared_at: meta.isPublic ? new Date().toISOString() : null,
        images: meta.images || {},
        question_count: questions.length,
      })
      .select()
      .single(),
  ) as Bank

  try {
    const BATCH = 40
    for (let start = 0; start < questions.length; start += BATCH) {
      const rows = questions.slice(start, start + BATCH).map((q, i) => {
        const imageKey = q.image && meta.images?.[q.image] ? q.image : null
        return questionRow(q, created.id, start + i, imageKey)
      })
      const res = await db.from('questions').insert(rows)
      if (res.error) throw res.error
    }
  } catch (err) {
    // Roll back the empty bank so the user does not see a half-imported bank
    try {
      await db.from('banks').delete().eq('id', created.id)
    } catch {
      /* ignore rollback failure */
    }
    throw err
  }
  return created
}

/** Append parsed questions (already deduplicated and with any image keys remapped) to an existing bank. */
export async function appendQuestionsToBank(
  bank: Bank,
  questions: ParsedQuestion[],
  extraImages: Record<string, string>,
  sourceName: string | null,
): Promise<Bank> {
  const existingCount = bank.question_count || 0
  const mergedImages: Record<string, string> = { ...(bank.images || {}), ...(extraImages || {}) }
  const insertedIds: number[] = []
  try {
    const BATCH = 40
    for (let start = 0; start < questions.length; start += BATCH) {
      const rows = questions.slice(start, start + BATCH).map((q, i) => {
        const imageKey = q.image && (extraImages || {})[q.image] ? q.image : null
        return questionRow(q, bank.id, existingCount + start + i, imageKey)
      })
      const res = await db.from('questions').insert(rows).select('id')
      if (res.error) throw res.error
      for (const r of (res.data as Array<{ id: number }>) || []) insertedIds.push(r.id)
    }
    const updateRes = await db
      .from('banks')
      .update({
        question_count: existingCount + questions.length,
        images: mergedImages,
        source_name: sourceName || bank.source_name || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', bank.id)
      .select()
      .maybeSingle()
    if (updateRes.error) throw updateRes.error
    const updated = updateRes.data as Bank | null
    if (!updated) throw new Error('没有权限更新这个题库')
    return updated
  } catch (err) {
    // best-effort rollback of the newly inserted questions
    if (insertedIds.length) {
      try {
        await db.from('questions').delete().in('id', insertedIds)
      } catch {
        /* ignore */
      }
    }
    throw err
  }
}

export async function setBankShared(bankId: number, shared: boolean, authorName: string): Promise<Bank> {
  const res = await db
    .from('banks')
    .update({
      is_public: shared,
      shared_at: shared ? new Date().toISOString() : null,
      author_name: authorName,
      updated_at: new Date().toISOString(),
    })
    .eq('id', bankId)
    .select()
  if (res.error) throw res.error
  const rows = (res.data as Bank[] | null) ?? []
  if (!rows.length) throw new Error('没有修改成功：只有管理员可以共享题库')
  return rows[0]
}

export async function updateBankFields(
  bankId: number,
  fields: Partial<Pick<Bank, 'title' | 'subject' | 'question_count' | 'source_name' | 'images'>>,
): Promise<Bank> {
  const res = await db
    .from('banks')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', bankId)
    .select()
  if (res.error) throw res.error
  const rows = (res.data as Bank[] | null) ?? []
  if (!rows.length) throw new Error('没有修改成功：只有题库主人或管理员能改这个题库')
  return rows[0]
}

export async function deleteBank(id: number): Promise<number> {
  const res = await db.from('banks').delete().eq('id', id).select('id')
  if (res.error) throw res.error
  return Array.isArray(res.data) ? res.data.length : 0
}

export async function deleteQuestion(id: number): Promise<number> {
  const res = await db.from('questions').delete().eq('id', id).select('id')
  if (res.error) throw res.error
  return Array.isArray(res.data) ? res.data.length : 0
}

export async function updateQuestionFull(
  id: number,
  patch: {
    type: Question['type']
    stem: string
    options: Question['options']
    answer: string[]
    explanation: string | null
    image_key: string | null
    answer_groups: string[][] | null
    fill_mode: string | null
    is_hot?: boolean
    exam_kind?: 'short' | 'comprehensive' | null
  },
): Promise<Question> {
  const res = await db.from('questions').update(patch).eq('id', id).select(
    'id, bank_id, order_index, type, stem, options, answer, explanation, image_key, answer_groups, fill_mode, is_hot, exam_kind',
  )
  if (res.error) throw res.error
  const rows = (res.data as Question[] | null) ?? []
  if (!rows.length) throw new Error('没有修改成功：只有题库主人或管理员能改这道题')
  return rows[0]
}

export async function updateQuestionExplanation(id: number, explanation: string): Promise<number> {
  const res = await db.from('questions').update({ explanation }).eq('id', id).select('id')
  if (res.error) throw res.error
  return Array.isArray(res.data) ? res.data.length : 0
}

/* ---------------- Bank favorites ---------------- */

export async function listFavoriteBankIds(): Promise<number[]> {
  const res = await db.from('bank_favorites').select('bank_id')
  return ((must(res) ?? []) as Array<{ bank_id: number }>).map((r) => Number(r.bank_id))
}

export async function addBankFavorite(bankId: number): Promise<void> {
  const res = await db.from('bank_favorites').insert({ bank_id: bankId })
  if (res.error) throw res.error
}

export async function removeBankFavorite(bankId: number): Promise<void> {
  const res = await db.from('bank_favorites').delete().eq('bank_id', bankId)
  if (res.error) throw res.error
}

/* ---------------- Practice data ---------------- */

export async function listStats(): Promise<QuestionStat[]> {
  const res = await db
    .from('question_stats')
    .select('question_id, bank_id, correct_count, wrong_count, starred, last_result')
  return (must(res) ?? []) as QuestionStat[]
}

export async function listBankStats(bankId: number): Promise<QuestionStat[]> {
  const res = await db
    .from('question_stats')
    .select('question_id, bank_id, correct_count, wrong_count, starred, last_result')
    .eq('bank_id', bankId)
  return (must(res) ?? []) as QuestionStat[]
}

export async function saveStat(stat: QuestionStat): Promise<QuestionStat | null> {
  const res = await db
    .from('question_stats')
    .upsert(
      {
        question_id: stat.question_id,
        bank_id: stat.bank_id,
        correct_count: stat.correct_count,
        wrong_count: stat.wrong_count,
        starred: stat.starred,
        last_result: stat.last_result,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'owner_id,question_id' },
    )
    .select()
  if (res.error) throw res.error
  const rows = res.data as QuestionStat[] | null
  return rows && rows.length ? rows[0] : null
}

export async function addSession(input: {
  bank_id: number | null
  bank_title: string | null
  mode: string
  total: number
  correct: number
  duration_sec: number
}): Promise<void> {
  const res = await db.from('practice_sessions').insert(input)
  if (res.error) throw res.error
}

export async function listSessions(limit = 60): Promise<PracticeSession[]> {
  const res = await db
    .from('practice_sessions')
    .select('id, bank_id, bank_title, mode, total, correct, duration_sec, created_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  return (must(res) ?? []) as PracticeSession[]
}

/* ---------------- Study pulse ---------------- */

export async function touchPresence(): Promise<void> {
  const res = await db
    .from('study_presence')
    .upsert({ last_seen_at: new Date().toISOString() }, { onConflict: 'owner_id' })
  if (res.error) throw res.error
}

export async function getStudyPulse(): Promise<StudyPulse> {
  const res = await db.rpc('get_study_pulse')
  return must(res) as StudyPulse
}

/* ---------------- Admin ---------------- */

export async function listAdmins(): Promise<AdminRow[]> {
  const res = await db.from('app_admins').select('owner_id, display_name, created_at').order('created_at', { ascending: true })
  return (must(res) ?? []) as AdminRow[]
}

export async function claimAdmin(code: string, name: string | null): Promise<{ ok: boolean; reason?: string; already?: boolean; first?: boolean }> {
  const res = await db.rpc('claim_admin', { p_code: code, p_name: name })
  return must(res) as { ok: boolean; reason?: string; already?: boolean; first?: boolean }
}

/* ---------------- Comments / discussion ---------------- */

export async function listComments(bankId: number): Promise<CommentRow[]> {
  const res = await db
    .from('comments')
    .select('id, bank_id, owner_id, author_name, content, created_at')
    .eq('bank_id', bankId)
    .order('created_at', { ascending: false })
    .limit(200)
  return (must(res) ?? []) as CommentRow[]
}

export async function addComment(bankId: number, authorName: string | null, content: string, parentId: number | null = null): Promise<CommentRow> {
  const res = await db
    .from('comments')
    .insert({ bank_id: bankId, author_name: authorName, content, parent_id: parentId })
    .select('id, bank_id, owner_id, author_name, content, created_at')
    .single()
  return must(res) as CommentRow
}

export async function deleteComment(id: number): Promise<number> {
  const res = await db.from('comments').delete().eq('id', id).select('id')
  if (res.error) throw res.error
  return Array.isArray(res.data) ? res.data.length : 0
}


/* ---------------- Global discussion (home lounge) ---------------- */

export async function listGlobalComments(limit = 40): Promise<GlobalCommentRow[]> {
  const res = await db
    .from('global_comments')
    .select('id, owner_id, parent_id, author_name, content, created_at, pinned, likes')
    .order('created_at', { ascending: false })
    .limit(limit)
  return (must(res) ?? []) as GlobalCommentRow[]
}

export async function addGlobalComment(authorName: string | null, content: string, parentId: number | null = null): Promise<GlobalCommentRow> {
  const res = await db
    .from('global_comments')
    .insert({ author_name: authorName, content, parent_id: parentId })
    .select('id, owner_id, parent_id, author_name, content, created_at, pinned, likes')
    .single()
  return must(res) as GlobalCommentRow
}

export async function deleteGlobalComment(id: number): Promise<number> {
  const res = await db.from('global_comments').delete().eq('id', id).select('id')
  if (res.error) throw res.error
  return Array.isArray(res.data) ? res.data.length : 0
}


/** Best-effort log of every graded answer, used for the site-wide "answered today" counter. */
export async function logAnswerEvent(questionId: number, bankId: number, correct: boolean | null): Promise<void> {
  if (correct === null) return
  try {
    const res = await db.from('answer_events').insert({ question_id: questionId, bank_id: bankId, correct })
    if (res.error) throw res.error
  } catch {
    /* statistics are best-effort: never block the student's progress */
  }
}





/* ---------------- Practice checkpoints (resume where you left off) ---------------- */

export interface PracticeCheckpoint {
  question_id: number | null
  idx: number
  updated_at: string
  /** Answers in this round, so live accuracy and answered state survive a saved exit. */
  answers?: Record<string, { response: string[] | string; submitted: boolean; correct: boolean | null; revealed?: boolean; unanswered?: boolean }>
  /** Fixed random order (question ids) so re-entering does not reshuffle. */
  question_order?: number[] | null
}

export async function getCheckpoint(
  bankId: number,
  mode: string,
  qtype: string,
): Promise<PracticeCheckpoint | null> {
  const res = await db
    .from('practice_checkpoints')
    .select('question_id, idx, updated_at, answers, question_order')
    .eq('bank_id', bankId)
    .eq('mode', mode)
    .eq('qtype', qtype)
    .maybeSingle()
  return must(res)
}

export async function saveCheckpoint(
  bankId: number,
  mode: string,
  qtype: string,
  questionId: number,
  idx: number,
  extra?: { answers?: Record<number | string, unknown>; order?: number[] | null },
): Promise<void> {
  const payload: Record<string, unknown> = {
    bank_id: bankId,
    mode,
    qtype,
    question_id: questionId,
    idx,
    updated_at: new Date().toISOString(),
  }
  if (extra?.answers !== undefined) payload.answers = extra.answers
  if (extra?.order !== undefined) payload.question_order = extra.order
  const res = await db.from('practice_checkpoints').upsert(payload, { onConflict: 'owner_id,bank_id,mode,qtype' })
  if (res.error) throw res.error
}

export async function clearCheckpoint(bankId: number, mode: string, qtype: string): Promise<void> {
  const res = await db
    .from('practice_checkpoints')
    .delete()
    .eq('bank_id', bankId)
    .eq('mode', mode)
    .eq('qtype', qtype)
  if (res.error) throw res.error
}


/* ---------------- Profile (nickname / avatar) ---------------- */

export interface AppProfileRow {
  owner_id: string
  display_name: string
  avatar_url: string | null
}

export async function getMyProfile(): Promise<AppProfileRow | null> {
  const res = await db.from('app_profiles').select('owner_id, display_name, avatar_url').maybeSingle()
  return must(res)
}

export async function saveMyProfile(displayName: string, avatarUrl: string | null): Promise<AppProfileRow> {
  const res = await db
    .from('app_profiles')
    .upsert(
      { display_name: displayName, avatar_url: avatarUrl, updated_at: new Date().toISOString() },
      { onConflict: 'owner_id' },
    )
    .select('owner_id, display_name, avatar_url')
    .single()
  return must(res)
}


/** One row per graded answer — the source of truth for today's activity and accuracy. */
export async function listAnswerEvents(limit = 3000): Promise<import('../types').AnswerEventRow[]> {
  const res = await db
    .from('answer_events')
    .select('id, owner_id, question_id, bank_id, correct, created_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  return (must(res) ?? []) as import('../types').AnswerEventRow[]
}


export async function listMyLikes(scope: 'bank' | 'global'): Promise<number[]> {
  const res = await db.from('comment_likes').select('post_id').eq('scope', scope)
  const rows = (must(res) ?? []) as Array<{ post_id: number }>
  return rows.map((r) => r.post_id)
}

export async function togglePostLike(scope: 'bank' | 'global', postId: number, like: boolean): Promise<number> {
  const res = await db.rpc('toggle_post_like', { p_scope: scope, p_post_id: postId, p_like: like })
  return Number(must(res) ?? 0)
}

export async function adminPinPost(scope: 'bank' | 'global', postId: number, pinned: boolean): Promise<boolean> {
  const res = await db.rpc('admin_pin_post', { p_scope: scope, p_post_id: postId, p_pinned: pinned })
  return Boolean(must(res))
}


export async function logLogin(authorName: string | null): Promise<void> {
  const profile = await getMyProfile().catch(() => null)
  const res = await db.from('login_events').insert({ author_name: profile?.display_name || authorName })
  if (res.error) throw res.error
}

export async function listTodayLogins(): Promise<import('../types').LoginEventRow[]> {
  const res = await db
    .from('login_events')
    .select('id, owner_id, author_name, created_at')
    .order('created_at', { ascending: false })
    .limit(500)
  return (must(res) ?? []) as import('../types').LoginEventRow[]
}


export async function listAdminTodayAnswers(ownerId: string): Promise<import('../types').AdminAnswerRow[]> {
  const res = await db.rpc('admin_today_answers', { p_owner: ownerId })
  return (must(res) ?? []) as import('../types').AdminAnswerRow[]
}

export interface AdminAnswerCount {
  owner_id: string
  count: number
  name: string
}

export async function listAdminTodayAnswerCounts(): Promise<AdminAnswerCount[]> {
  const res = await db.rpc('admin_today_answer_counts')
  return (must(res) ?? []) as AdminAnswerCount[]
}


export interface PracticeCheckpointRow extends PracticeCheckpoint {
  bank_id: number
  mode: string
  qtype: string
}

export async function getLatestCheckpoint(): Promise<PracticeCheckpointRow | null> {
  const res = await db
    .from('practice_checkpoints')
    .select('bank_id, mode, qtype, question_id, idx, updated_at')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return must(res) as PracticeCheckpointRow | null
}


/* ---------------- Materials library ---------------- */

const MATERIAL_COLUMNS =
  'id, owner_id, uploader_name, title, description, category, subject, file_path, file_name, file_size, mime_type, file_ext, download_count, created_at'

export async function listMaterials(): Promise<MaterialRow[]> {
  const res = await db
    .from('materials')
    .select(MATERIAL_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(500)
  return (must(res) ?? []) as MaterialRow[]
}

export async function createMaterial(input: {
  uploaderName: string | null
  title: string
  description: string | null
  category: string
  subject: string | null
  filePath: string
  fileName: string
  fileSize: number
  mimeType: string | null
  fileExt: string
}): Promise<MaterialRow> {
  const res = await db
    .from('materials')
    .insert({
      uploader_name: input.uploaderName,
      title: input.title,
      description: input.description,
      category: input.category,
      subject: input.subject,
      file_path: input.filePath,
      file_name: input.fileName,
      file_size: input.fileSize,
      mime_type: input.mimeType,
      file_ext: input.fileExt,
    })
    .select(MATERIAL_COLUMNS)
    .single()
  return must(res) as MaterialRow
}

export async function deleteMaterial(id: number): Promise<number> {
  const res = await db.from('materials').delete().eq('id', id).select('id')
  if (res.error) throw res.error
  return Array.isArray(res.data) ? res.data.length : 0
}

export async function incrementMaterialDownload(id: number): Promise<number> {
  const res = await db.rpc('increment_material_download', { p_id: id })
  return Number(must(res) ?? 0)
}
