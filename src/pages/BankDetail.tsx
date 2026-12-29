import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Bank, CommentRow, ParsedQuestion, Question, QuestionStat, QuestionType } from '../types'
import type { PageProps } from '../pageTypes'
import {
  addBankFavorite,
  addComment,
  dbMessage,
  deleteComment,
  deleteQuestion,
  getBank,
  getQuestions,
  listAdmins,
  listBankStats,
  listComments,
  listFavoriteBankIds,
  removeBankFavorite,
  setBankShared,
  updateBankFields,
  updateQuestionExplanation,
  updateQuestionFull,
} from '../lib/db'
import { friendlyAiError, generateExplanations } from '../lib/ai'
import { loadMyAi } from '../lib/myAi'
import { fileToDataUrl } from '../lib/images'
import { ALL_TYPES, answerText, formatDateTime, publicName, summarizeStats, TYPE_COLOR, TYPE_LABEL } from '../lib/utils'
import { BankBadge, ConfirmDialog, CopyQuestionButton, EmptyState, QuestionImage, Skeleton, Spinner, TypeChip } from '../components/ui'
import { Icon, type IconName } from '../components/Icons'
import { getCachedAvatar } from '../lib/profile'
import MathText, { ReadableMathText } from '../components/MathText'
import QuestionEditor from '../components/QuestionEditor'
import ExamSetup from '../components/ExamSetup'
import { formatExamSummary, type ExamPaper } from '../lib/exam'

interface ModeCard {
  key: string
  title: string
  desc: string
  icon: IconName
  color: string
  disabled: boolean
  wide?: boolean
}

export default function BankDetail({ bankId, session, navigate, toast }: PageProps & { bankId: number }) {
  const [loading, setLoading] = useState(true)
  const [bank, setBank] = useState<Bank | null>(null)
  const [questions, setQuestions] = useState<Question[]>([])
  const [stats, setStats] = useState<QuestionStat[]>([])
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [visibleCount, setVisibleCount] = useState(20)
  const [numQuery, setNumQuery] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [favorite, setFavorite] = useState(false)
  const [favBusy, setFavBusy] = useState(false)

  const [comments, setComments] = useState<CommentRow[]>([])
  const [commentsLoading, setCommentsLoading] = useState(false)
  const [commentDraft, setCommentDraft] = useState('')
  const [commentBusy, setCommentBusy] = useState(false)
  const [commentToDelete, setCommentToDelete] = useState<CommentRow | null>(null)
  const [deletingComment, setDeletingComment] = useState(false)
  const [shareConfirm, setShareConfirm] = useState<null | 'share' | 'unshare'>(null)
  const [shareBusy, setShareBusy] = useState(false)
  const [examOpen, setExamOpen] = useState(false)
  const [selectedType, setSelectedType] = useState<QuestionType | 'all'>(() => {
    try {
      const saved = localStorage.getItem(`st_bank_type_${bankId}`)
      if (saved && saved !== 'all' && (ALL_TYPES as string[]).includes(saved)) return saved as QuestionType
    } catch {
      /* ignore */
    }
    return 'all'
  })

  // Manage: edit bank info / append docs / AI explanations / delete question
  const [editOpen, setEditOpen] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editSubject, setEditSubject] = useState('')
  const [editBusy, setEditBusy] = useState(false)
  const [qToDelete, setQToDelete] = useState<Question | null>(null)
  const [deletingQ, setDeletingQ] = useState(false)
  const [explaining, setExplaining] = useState(false)
  const [qEditId, setQEditId] = useState<number | null>(null)
  const [qEditDraft, setQEditDraft] = useState<ParsedQuestion | null>(null)
  const [savingQ, setSavingQ] = useState(false)
  const [pendingImages, setPendingImages] = useState<Record<string, string>>({})

  useEffect(() => {
    let cancelled = false
    listAdmins()
      .then((rows) => {
        if (!cancelled) setIsAdmin(rows.some((a) => a.owner_id === session.user.id))
      })
      .catch(() => {
        /* best effort */
      })
    return () => {
      cancelled = true
    }
  }, [session.user.id])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const b = await getBank(bankId)
      if (!b) {
        setBank(null)
        return
      }
      const [qs, st, favIds] = await Promise.all([
        getQuestions(bankId),
        listBankStats(bankId),
        listFavoriteBankIds().catch(() => [] as number[]),
      ])
      setBank(b)
      setQuestions(qs)
      setStats(st)
      setFavorite(favIds.includes(bankId))
      if (b.is_public) {
        setCommentsLoading(true)
        try {
          setComments(await listComments(bankId))
        } catch {
          setComments([])
        } finally {
          setCommentsLoading(false)
        }
      } else {
        setComments([])
      }
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setLoading(false)
    }
  }, [bankId, toast])

  useEffect(() => {
    try {
      localStorage.setItem(`st_bank_type_${bankId}`, selectedType)
    } catch {
      /* ignore */
    }
  }, [bankId, selectedType])

  useEffect(() => {
    load()
  }, [load])

  const sum = useMemo(() => summarizeStats(stats, bankId), [stats, bankId])
  const statByQuestion = useMemo(() => {
    const m = new Map<number, QuestionStat>()
    for (const s of stats) m.set(s.question_id, s)
    return m
  }, [stats])

  const typeCounts = useMemo(() => {
    const counts = new Map<QuestionType, number>()
    for (const q of questions) counts.set(q.type, (counts.get(q.type) || 0) + 1)
    return ALL_TYPES.filter((t) => (counts.get(t) || 0) > 0).map((t) => ({ type: t, count: counts.get(t) || 0 }))
  }, [questions])

  const commentRoots = useMemo(
    () => comments.filter((c) => c.parent_id == null).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [comments],
  )

  const numById = useMemo(() => {
    const m = new Map<number, number>()
    questions.forEach((q, i) => m.set(q.id, i + 1))
    return m
  }, [questions])

  const wantedNums = useMemo(() => {
    const raw = numQuery.trim()
    if (!raw) return null
    const nums = new Set<number>()
    const cleaned = raw.replace(/[第题号#]/g, ' ')
    const rangeRe = /(\d+)\s*[-~—–至到]\s*(\d+)/g
    let m: RegExpExecArray | null
    while ((m = rangeRe.exec(cleaned))) {
      const a = Number(m[1])
      const b = Number(m[2])
      if (b >= a && b - a <= 500) for (let n = a; n <= b; n++) nums.add(n)
    }
    const rest = cleaned.replace(rangeRe, ' ')
    for (const tok of rest.match(/\d+/g) || []) nums.add(Number(tok))
    return nums
  }, [numQuery])

  const listByType = useMemo(
    () => (selectedType === 'all' ? questions : questions.filter((q) => q.type === selectedType)),
    [questions, selectedType],
  )
  const filteredList = useMemo(
    () => (wantedNums ? listByType.filter((q) => wantedNums.has(numById.get(q.id) || 0)) : listByType),
    [listByType, wantedNums, numById],
  )
  const shown = filteredList.slice(0, visibleCount)
  const missingCount = questions.filter((q) => !q.explanation?.trim()).length

  useEffect(() => {
    setVisibleCount(20)
  }, [selectedType, numQuery])


  const isOwner = !!bank && bank.owner_id === session.user.id
  const canManage = isOwner || isAdmin

  async function toggleFavorite() {
    if (!bank || favBusy) return
    const next = !favorite
    setFavorite(next)
    setFavBusy(true)
    try {
      if (next) await addBankFavorite(bank.id)
      else await removeBankFavorite(bank.id)
      toast(next ? '已收藏题库，可在「题库 → 收藏」里快速找到' : '已取消收藏', 'success')
    } catch (e: any) {
      setFavorite(!next)
      toast(dbMessage(e), 'error')
    } finally {
      setFavBusy(false)
    }
  }

  async function confirmShare() {
    if (!bank || !shareConfirm) return
    const next = shareConfirm === 'share'
    setShareBusy(true)
    try {
      const updated = await setBankShared(bank.id, next, bank.author_name || publicName(session.user))
      setBank({ ...bank, ...updated })
      toast(
        next ? '已共享给所有人，同学现在能刷这套题并留言了' : '已取消共享，其他同学将看不到这套题',
        'success',
      )
      if (next) {
        try {
          setComments(await listComments(bank.id))
        } catch {
          /* ignore */
        }
      } else {
        setComments([])
      }
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setShareBusy(false)
      setShareConfirm(null)
    }
  }

  function openEdit() {
    if (!bank) return
    setEditTitle(bank.title)
    setEditSubject(bank.subject || '')
    setEditOpen(true)
  }

  async function saveEdit() {
    if (!bank) return
    const t = editTitle.trim()
    if (!t) {
      toast('题库名称不能为空', 'info')
      return
    }
    setEditBusy(true)
    try {
      const updated = await updateBankFields(bank.id, { title: t.slice(0, 60), subject: editSubject.trim().slice(0, 30) || null })
      setBank({ ...bank, ...updated })
      toast('题库信息已更新', 'success')
      setEditOpen(false)
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setEditBusy(false)
    }
  }

  async function fillExplanations() {
    if (!bank) return
    const missing = questions.filter((q) => !q.explanation?.trim())
    if (!missing.length) {
      toast('所有题目都已经有解析了', 'info')
      return
    }
    const myAi = loadMyAi()
    if (!myAi && !isAdmin) {
      toast('请先在「我的 → 我的 AI 配置」里填写你自己的 AI，或让管理员来补全', 'info')
      return
    }
    setExplaining(true)
    try {
      const map = await generateExplanations(
        missing.map((q) => ({
          id: q.id,
          type: q.type,
          stem: q.stem,
          options: q.options,
          answer: q.answer,
          answer_groups: q.answer_groups,
          fill_mode: q.fill_mode,
        })),
        { personalAi: myAi },
      )
      let okCount = 0
      for (const q of missing) {
        const text = map[q.id]?.trim()
        if (!text) continue
        try {
          const n = await updateQuestionExplanation(q.id, text)
          if (n > 0) {
            okCount += 1
            setQuestions((prev) => prev.map((x) => (x.id === q.id ? { ...x, explanation: text } : x)))
          }
        } catch {
          /* skip single failure */
        }
      }
      toast(
        okCount ? `已为 ${okCount} 道题补全解析` : 'AI 没有返回可用的解析，请稍后再试',
        okCount ? 'success' : 'error',
      )
    } catch (e: any) {
      toast(friendlyAiError(e), 'error')
    } finally {
      setExplaining(false)
    }
  }

  async function addEditorImage(file: File): Promise<string | null> {
    if (!bank) return null
    try {
      const dataUrl = await fileToDataUrl(file)
      const used = new Set([...Object.keys(bank.images || {}), ...Object.keys(pendingImages)])
      let n = 1
      let key = `手动图${n}`
      while (used.has(key)) {
        n += 1
        key = `手动图${n}`
      }
      setPendingImages((prev) => ({ ...prev, [key]: dataUrl }))
      return key
    } catch {
      toast('图片读取失败，请换一张图片', 'error')
      return null
    }
  }

  function openQuestionEdit(q: Question) {
    setPendingImages({})
    setQEditId(q.id)
    setQEditDraft({
      type: q.type,
      stem: q.stem,
      options: (q.options || []).map((o) => ({ ...o })),
      answer: [...(q.answer || [])],
      explanation: q.explanation || '',
      image: q.image_key || '',
      answer_groups: q.answer_groups?.length ? q.answer_groups.map((g) => [...g]) : undefined,
      fill_mode: q.fill_mode === 'any_order' ? 'any_order' : 'ordered',
      is_hot: !!q.is_hot,
      exam_kind: q.type === 'essay' ? (q.exam_kind === 'comprehensive' ? 'comprehensive' : 'short') : undefined,
    })
  }

  async function saveQuestionEdit() {
    if (qEditId == null || !qEditDraft) return
    if (!qEditDraft.stem.trim()) {
      toast('题干不能为空', 'info')
      return
    }
    if (!bank) return
    setSavingQ(true)
    try {
      const d = qEditDraft
      let currentBank = bank
      if (Object.keys(pendingImages).length) {
        const mergedImages = { ...(bank.images || {}), ...pendingImages }
        currentBank = await updateBankFields(bank.id, { images: mergedImages })
        setBank(currentBank)
      }
      const updated = await updateQuestionFull(qEditId, {
        type: d.type,
        stem: d.stem.trim(),
        options: d.type === 'single' || d.type === 'multiple' || d.type === 'judge' ? d.options : [],
        answer: d.answer || [],
        explanation: d.explanation.trim() || null,
        image_key: d.image || null,
        answer_groups: d.type === 'fill' ? d.answer_groups || null : null,
        fill_mode: d.type === 'fill' ? d.fill_mode || 'ordered' : null,
        is_hot: !!d.is_hot,
        exam_kind: d.type === 'essay' ? (d.exam_kind === 'comprehensive' ? 'comprehensive' : 'short') : null,
      })
      setQuestions((prev) => prev.map((x) => (x.id === qEditId ? updated : x)))
      setPendingImages({})
      setQEditId(null)
      setQEditDraft(null)
      toast('题目已保存', 'success')
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setSavingQ(false)
    }
  }

  async function confirmDeleteQuestion() {
    if (!qToDelete || !bank) return
    setDeletingQ(true)
    try {
      const removed = await deleteQuestion(qToDelete.id)
      if (!removed) {
        toast('删除失败，可能没有权限', 'error')
      } else {
        const newCount = Math.max(0, (bank.question_count || questions.length) - 1)
        try {
          const updated = await updateBankFields(bank.id, { question_count: newCount })
          setBank({ ...bank, ...updated })
        } catch {
          setBank({ ...bank, question_count: newCount })
        }
        setQuestions((prev) => prev.filter((x) => x.id !== qToDelete.id))
        setStats((prev) => prev.filter((s) => s.question_id !== qToDelete.id))
        setExpanded((prev) => {
          const next = new Set(prev)
          next.delete(qToDelete.id)
          return next
        })
        toast('题目已删除', 'success')
      }
      setQToDelete(null)
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setDeletingQ(false)
    }
  }

  async function submitComment() {
    if (!bank) return
    const content = commentDraft.trim()
    if (!content) return
    if (content.length > 500) {
      toast('留言最多 500 字，精简一下吧', 'info')
      return
    }
    setCommentBusy(true)
    try {
      const row = await addComment(bank.id, publicName(session.user), content)
      setComments((prev) => [row, ...prev])
      setCommentDraft('')
      toast('留言已发布', 'success')
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setCommentBusy(false)
    }
  }

  async function confirmDeleteComment() {
    if (!commentToDelete) return
    setDeletingComment(true)
    try {
      const removed = await deleteComment(commentToDelete.id)
      if (!removed) {
        toast('删除失败，可能没有权限', 'error')
      } else {
        setComments((prev) => prev.filter((c) => c.id !== commentToDelete.id))
        toast('留言已删除', 'success')
      }
      setCommentToDelete(null)
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setDeletingComment(false)
    }
  }

  if (loading) {
    return (
      <div className="page">
        <div className="container narrow">
          <div className="card detail-hero">
            <Skeleton height={60} width={60} radius={17} />
            <Skeleton height={24} width="60%" />
            <Skeleton height={14} width="40%" />
            <Skeleton height={8} width="100%" />
          </div>
        </div>
      </div>
    )
  }

  if (!bank) {
    return (
      <div className="page">
        <div className="container narrow">
          <EmptyState icon="alert" title="题库不存在或已被删除" text="它可能已经被删除了，回到题库列表看看别的吧">
            <button type="button" className="btn btn-primary" onClick={() => navigate('/banks')}>
              返回题库
            </button>
          </EmptyState>
        </div>
      </div>
    )
  }

  const total = bank.question_count || questions.length
  const mastery = total ? Math.round((sum.answered / total) * 100) : 0
  const filteredCount =
    selectedType === 'all' ? questions.length : typeCounts.find((t) => t.type === selectedType)?.count || 0
  const examCount = Math.min(filteredCount, 20)
  const typeQuestionIds =
    selectedType === 'all' ? null : new Set(questions.filter((q) => q.type === selectedType).map((q) => q.id))
  const wrongFiltered = typeQuestionIds
    ? stats.filter((x) => x.last_result === false && typeQuestionIds.has(x.question_id)).length
    : sum.wrongNow
  const starFiltered = typeQuestionIds
    ? stats.filter((x) => x.starred && typeQuestionIds.has(x.question_id)).length
    : sum.starred
  const typeParam = selectedType === 'all' ? '' : `&type=${selectedType}`

  const modes: ModeCard[] = [
    {
      key: 'order',
      title: '顺序练习',
      desc: `从第 1 题开始 · 共 ${filteredCount} 题`,
      icon: 'list',
      color: 'var(--blue)',
      disabled: filteredCount === 0,
    },
    {
      key: 'random',
      title: '随机练习',
      desc: `打乱顺序查漏补缺 · 共 ${filteredCount} 题`,
      icon: 'shuffle',
      color: 'var(--indigo)',
      disabled: filteredCount === 0,
    },
    {
      key: 'wrong',
      title: '错题重练',
      desc: wrongFiltered > 0 ? `${wrongFiltered} 道最近答错的题` : '还没有错题，继续加油',
      icon: 'repeat',
      color: 'var(--orange)',
      disabled: wrongFiltered === 0,
    },
    {
      key: 'star',
      title: '收藏练习',
      desc: starFiltered > 0 ? `${starFiltered} 道已收藏的题` : '刷题时点星标即可收藏',
      icon: 'star',
      color: 'var(--yellow)',
      disabled: starFiltered === 0,
    },
    {
      key: 'study',
      title: '背题模式',
      desc: `题目、答案和解析一起看 · 共 ${filteredCount} 题`,
      icon: 'book',
      color: 'var(--teal)',
      disabled: filteredCount === 0,
      wide: true,
    },
  ]

  function startExamPaper(paper: ExamPaper) {
    try {
      sessionStorage.setItem(`st_exam_paper_${bankId}`, JSON.stringify(paper))
    } catch {
      /* ignore */
    }
    setExamOpen(false)
    navigate(`/practice/${bankId}?mode=exam&t=${Date.now()}`)
  }

  function toggle(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="page">
      <div className="container narrow page-enter">
        <button type="button" className="back-btn" onClick={() => navigate('/banks')}>
          <Icon name="chevronLeft" size={20} />
          题库
        </button>

        <section className="card detail-hero">
          <div className="detail-head">
            <BankBadge subject={bank.subject} title={bank.title} size={60} />
            <div className="detail-title-wrap">
              <h1>{bank.title}</h1>
              <div className="detail-meta">
                {bank.subject ? <span className="meta-chip">{bank.subject}</span> : null}
                <span>{total} 道题</span>
                {bank.source_name ? <span className="meta-file">{bank.source_name}</span> : null}
                {bank.is_public ? (
                  <span className="shared-pill">
                    <Icon name="users" size={13} />
                    共享题库
                  </span>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              className={`fav-btn ${favorite ? 'on' : ''}`}
              disabled={favBusy}
              onClick={toggleFavorite}
              aria-pressed={favorite}
            >
              <Icon name={favorite ? 'starFill' : 'star'} size={18} />
              {favorite ? '已收藏' : '收藏'}
            </button>
          </div>

          <div className="detail-stats">
            <div>
              <b>{sum.answered}</b>
              <span>已练题数</span>
            </div>
            <div>
              <b>{sum.answered ? `${sum.accuracy}%` : '—'}</b>
              <span>累计正确率</span>
            </div>
            <div>
              <b>{sum.mastered}</b>
              <span>最近答对</span>
            </div>
          </div>

          <div className="detail-progress">
            <div className="progress-head">
              <span>我的练习进度</span>
              <span>{sum.answered}/{total} 题 · {mastery}%</span>
            </div>
            <div className="progress-track">
              <span className="progress-fill" style={{ width: `${mastery}%` }} />
            </div>
          </div>

          {canManage ? (
            <div className="owner-row">
              <div className="manage-btns">
                <button
                  type="button"
                  className={`btn btn-sm ${bank.is_public ? 'btn-secondary' : 'btn-primary'}`}
                  disabled={shareBusy}
                  onClick={() => setShareConfirm(bank.is_public ? 'unshare' : 'share')}
                >
                  <Icon name="users" size={17} />
                  {bank.is_public ? '取消共享' : '共享给所有人'}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={openEdit}>
                  <Icon name="edit" size={16} />
                  编辑信息
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => navigate(`/upload?bank=${bank.id}`)}
                >
                  <Icon name="plus" size={16} />
                  追加资料
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={explaining || missingCount === 0}
                  onClick={fillExplanations}
                >
                  {explaining ? <Spinner size={15} color="currentColor" /> : <Icon name="sparkles" size={16} />}
                  {explaining ? 'AI 补全中…' : missingCount ? `AI 补全解析（${missingCount}）` : '解析已齐全'}
                </button>
              </div>
              <span className="owner-hint">
                {bank.is_public
                  ? `${bank.author_name || publicName(session.user)} 共享中 · 同学可以在「共享题库」里刷题和留言`
                  : '共享后所有登录的同学都能刷这套题并留言；追加资料时会自动跳过重复题'}
              </span>
            </div>
          ) : bank.is_public ? (
            <p className="shared-note">
              这套题库由 {bank.author_name || '同学'} 共享，你的练习进度、正确率和错题会单独记录在自己账号下。
            </p>
          ) : null}
        </section>

        <section className="section">
          <div className="section-head">
            <h2>开始练习</h2>
            <span className="section-note">先选题型，再选练习方式</span>
          </div>
          <div className="card practice-picker">
            <div className="picker-title">选择题型</div>
            <div className="type-filter-row" role="tablist" aria-label="选择题型">
              <button
                type="button"
                role="tab"
                aria-selected={selectedType === 'all'}
                className={`type-filter-chip ${selectedType === 'all' ? 'active' : ''}`}
                onClick={() => setSelectedType('all')}
              >
                全部<span className="tfc-count">{questions.length}</span>
              </button>
              {typeCounts.map(({ type, count }) => (
                <button
                  type="button"
                  role="tab"
                  key={type}
                  aria-selected={selectedType === type}
                  className={`type-filter-chip ${selectedType === type ? 'active' : ''}`}
                  onClick={() => setSelectedType(type)}
                >
                  <span className="tfc-dot" style={{ background: TYPE_COLOR[type] }} />
                  {TYPE_LABEL[type]}
                  <span className="tfc-count">{count}</span>
                </button>
              ))}
            </div>
            <div className="picker-divider" />
            <div className="picker-title">练习方式</div>
            <p className="picker-hint">
              已选「{selectedType === 'all' ? '全部题型' : TYPE_LABEL[selectedType]}」· 共 {filteredCount} 题；下面每种方式都会按这个题型筛题
            </p>
          </div>
          <div className="mode-grid">
            {modes.map((m) => (
              <button
                type="button"
                key={m.key}
                className={`mode-card ${m.wide ? 'wide' : ''}`}
                disabled={m.disabled}
                onClick={() => navigate(`/practice/${bank.id}?mode=${m.key}${typeParam}&t=${Date.now()}`)}
              >
                <span
                  className="mode-icon"
                  style={{ background: `color-mix(in srgb, ${m.color} 14%, transparent)`, color: m.color }}
                >
                  <Icon name={m.icon} size={24} strokeWidth={1.9} />
                </span>
                <span className="mode-text">
                  <strong>{m.title}</strong>
                  <small>{m.desc}</small>
                </span>
                <Icon name="chevronRight" size={18} color="var(--text-3)" />
              </button>
            ))}
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <h2>模拟考试</h2>
            <span className="section-note">独立于题型筛选，整卷随机组卷</span>
          </div>
          <div className="card exam-entry-card">
            <span className="exam-entry-icon">
              <Icon name="exam" size={26} strokeWidth={1.9} />
            </span>
            <div className="exam-entry-main">
              <div className="exam-entry-title">
                全真模拟考试
                <span className="exam-entry-tag">可自定义</span>
              </div>
              <p>{formatExamSummary(bank, questions)}</p>
            </div>
            <button type="button" className="btn btn-primary exam-entry-btn" onClick={() => setExamOpen(true)}>
              去组卷
              <Icon name="chevronRight" size={17} />
            </button>
          </div>
        </section>

        {bank.is_public ? (
          <section className="section">
            <div className="section-head">
              <h2>留言讨论</h2>
              <span className="section-note">{commentRoots.length ? `${commentRoots.length} 个帖子` : '还没有帖子'}</span>
            </div>

            <div className="card comment-card">
              <div className="comment-form">
                <div className="comment-avatar">
                  {getCachedAvatar() ? (
                    <img src={getCachedAvatar() as string} alt="" className="avatar-img" />
                  ) : (
                    publicName(session.user).slice(0, 1)
                  )}
                </div>
                <textarea
                  className="comment-input"
                  placeholder="有不懂的题、好的记忆方法，都可以在这里和同学讨论…"
                  value={commentDraft}
                  maxLength={500}
                  rows={2}
                  onChange={(e) => setCommentDraft(e.target.value)}
                />
              </div>
              <div className="comment-form-foot">
                <span className="hint">{commentDraft.length}/500</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!commentDraft.trim() || commentBusy}
                  onClick={submitComment}
                >
                  {commentBusy ? '发送中…' : '发帖子'}
                </button>
              </div>
            </div>

            {commentsLoading ? (
              <div className="comment-loading">
                <Spinner size={20} color="var(--blue)" />
              </div>
            ) : commentRoots.length === 0 ? (
              <p className="center-hint comment-empty">还没有人发帖，来做第一个吧</p>
            ) : (
              <div className="comment-list">
                {commentRoots.slice(0, 2).map((c) => {
                  const replyCount = comments.filter((r) => r.parent_id === c.id).length
                  const canDel = c.owner_id === session.user.id || isAdmin
                  const author = c.author_name?.trim() || '同学'
                  return (
                    <div
                      className="card comment-item comment-item-link"
                      key={c.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate(`/bank/${bank.id}/discuss/${c.id}`)}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/bank/${bank.id}/discuss/${c.id}`) }}
                    >
                      <div className="comment-avatar sm">
                      {c.owner_id === session.user.id && getCachedAvatar() ? (
                        <img src={getCachedAvatar() as string} alt="" className="avatar-img" />
                      ) : (
                        author.slice(0, 1)
                      )}
                    </div>
                      <div className="comment-main">
                        <div className="comment-meta">
                          <strong>{author}</strong>
                          {c.pinned ? <span className="pinned-badge">置顶</span> : null}
                          {c.owner_id === bank.owner_id ? <span className="tiny-tag neutral">题库作者</span> : null}
                          <span className="comment-time">{formatDateTime(c.created_at)}</span>
                          {canDel ? (
                            <button
                              type="button"
                              className="comment-del"
                              aria-label="删除留言"
                              onClick={(e) => { e.stopPropagation(); setCommentToDelete(c) }}
                            >
                              <Icon name="trash" size={15} />
                            </button>
                          ) : null}
                        </div>
                        <p className="comment-text">{c.content}</p>
                        <span className="reply-count">{replyCount ? `${replyCount} 条回复` : '还没人回复'}</span>
                      </div>
                    </div>
                  )
                })}
                <button
                  type="button"
                  className="btn btn-secondary btn-block btn-sm"
                  onClick={() => navigate(`/bank/${bank.id}/discuss`)}
                >
                  查看全部帖子
                </button>
              </div>
            )}
          </section>
        ) : canManage ? (
          <p className="center-hint shared-hint">把题库共享给所有人后，同学就能在这里刷题并留言讨论</p>
        ) : null}

        <section className="section">
          <div className="section-head">
            <h2>题目与解析</h2>
            <span className="section-note">点开可看答案和解析</span>
          </div>

          {questions.length > 0 ? (
            <div className="q-toolbar">
              <div className="type-filter-row q-filter-row" role="tablist" aria-label="按题型筛选题目">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedType === 'all'}
                  className={`type-filter-chip ${selectedType === 'all' ? 'active' : ''}`}
                  onClick={() => setSelectedType('all')}
                >
                  全部<span className="tfc-count">{questions.length}</span>
                </button>
                {typeCounts.map(({ type, count }) => (
                  <button
                    type="button"
                    role="tab"
                    key={type}
                    aria-selected={selectedType === type}
                    className={`type-filter-chip ${selectedType === type ? 'active' : ''}`}
                    onClick={() => setSelectedType(type)}
                  >
                    <span className="tfc-dot" style={{ background: TYPE_COLOR[type] }} />
                    {TYPE_LABEL[type]}
                    <span className="tfc-count">{count}</span>
                  </button>
                ))}
              </div>
              <div className="q-search">
                <Icon name="search" size={17} />
                <input
                  type="search"
                  inputMode="numeric"
                  enterKeyHint="search"
                  placeholder="搜题号，如 24"
                  aria-label="按题号搜索"
                  value={numQuery}
                  onChange={(e) => setNumQuery(e.target.value)}
                />
                {numQuery ? (
                  <button type="button" className="q-search-clear" aria-label="清空题号搜索" onClick={() => setNumQuery('')}>
                    <Icon name="close" size={13} />
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {questions.length === 0 ? (
            <EmptyState icon="file" title="这个题库里还没有题目" text="可以点上面的「追加资料」上传文档添加题目">
              {canManage ? (
                <button type="button" className="btn btn-primary" onClick={() => navigate(`/upload?bank=${bank.id}`)}>
                  <Icon name="plus" size={18} />
                  追加资料
                </button>
              ) : null}
            </EmptyState>
          ) : filteredList.length === 0 ? (
            <div className="card q-empty-filter">
              <p>
                {wantedNums
                  ? `没有找到第 ${numQuery.trim()} 题`
                  : `这个题库里没有「${selectedType === 'all' ? '全部' : TYPE_LABEL[selectedType]}」题`}
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setNumQuery('')
                  if (!listByType.length) setSelectedType('all')
                }}
              >
                清除筛选
              </button>
            </div>
          ) : (
            <div className="q-list">
              {shown.map((q) => {
                const st = statByQuestion.get(q.id)
                const open = expanded.has(q.id)
                return (
                  <div key={q.id} className={`q-preview ${open ? 'open' : ''}`}>
                    <CopyQuestionButton q={q} images={bank.images} toast={toast} className="q-preview-copy" />
                    <button type="button" className="q-preview-head" onClick={() => toggle(q.id)}>
                      <span className="q-num">{numById.get(q.id)}</span>
                      <span className="q-preview-main">
                        <span className="q-tags">
                          <TypeChip type={q.type} />
                          {q.is_hot ? (
                            <span className="hot-badge">
                              <Icon name="flame" size={12} />
                              高频
                            </span>
                          ) : null}
                          {st?.last_result === true ? <span className="tiny-tag ok">最近答对</span> : null}
                          {st?.last_result === false ? <span className="tiny-tag bad">最近答错</span> : null}
                          {st?.starred ? (
                            <span className="tiny-star" aria-label="已收藏">
                              <Icon name="starFill" size={14} />
                            </span>
                          ) : null}
                          {!q.answer.length ? <span className="tiny-tag neutral">无答案</span> : null}
                          {!q.explanation?.trim() ? <span className="tiny-tag neutral">无解析</span> : null}
                          {q.image_key ? <span className="tiny-tag neutral">含配图</span> : null}
                        </span>
                        <span className="q-stem-clamp">
                          <MathText text={q.stem} />
                        </span>
                      </span>
                      <Icon name="chevronDown" size={18} color="var(--text-3)" className={`q-chevron ${open ? 'rot' : ''}`} />
                    </button>
                    {open ? (
                      <div className="q-preview-body">
                        <QuestionImage images={bank.images} imageKey={q.image_key} />
                        {q.options.length > 0 ? (
                          <ul className="opt-static">
                            {q.options.map((o) => {
                              const right = q.answer.includes(o.key)
                              return (
                                <li key={o.key} className={right ? 'right' : ''}>
                                  <span className="opt-key">{q.type === 'judge' ? (o.key === 'T' ? '对' : '错') : o.key}</span>
                                  <span>
                                    <MathText text={o.text} />
                                  </span>
                                  {right ? <Icon name="check" size={16} /> : null}
                                </li>
                              )
                            })}
                          </ul>
                        ) : null}
                        <div className="answer-block">
                          <span className="answer-label">答案</span>
                          <span className="answer-value">
                            <ReadableMathText text={answerText(q)} />
                          </span>
                        </div>
                        <div className="explain-block">
                          <span className="explain-label">解析</span>
                          <p>
                            {q.explanation?.trim() ? (
                              <ReadableMathText text={q.explanation} />
                            ) : (
                              '这道题暂时没有解析，可以点上面的「AI 补全解析」'
                            )}
                          </p>
                        </div>
                        {canManage ? (
                          <div className="qmanage-row">
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openQuestionEdit(q)}>
                              <Icon name="edit" size={15} />
                              编辑题目
                            </button>
                            <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => setQToDelete(q)}>
                              <Icon name="trash" size={15} />
                              删除这道题
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}

          {filteredList.length > visibleCount ? (
            <button type="button" className="btn btn-secondary btn-block more-btn" onClick={() => setVisibleCount((c) => c + 30)}>
              加载更多（还有 {filteredList.length - visibleCount} 题）
            </button>
          ) : null}

          {questions.length > 0 ? (
            <p className="center-hint subtle">
              {filteredList.length === questions.length
                ? `共 ${questions.length} 道题`
                : `当前显示 ${filteredList.length} 题（共 ${questions.length} 题）`}
              {' · '}题型、答案、解析可以通过上面的「编辑信息」「AI 补全解析」维护
            </p>
          ) : null}
        </section>
      </div>

      <ExamSetup
        bank={bank}
        questions={questions}
        open={examOpen}
        onClose={() => setExamOpen(false)}
        onStart={startExamPaper}
      />

      <ConfirmDialog
        open={shareConfirm === 'share'}
        title="共享给所有人？"
        message={`「${bank.title}」会出现在所有同学的「共享题库」里，他们可以免费刷题、看解析并留言讨论。之后你随时可以取消共享。`}
        confirmText="确认共享"
        busy={shareBusy}
        onCancel={() => setShareConfirm(null)}
        onConfirm={confirmShare}
      />
      <ConfirmDialog
        open={shareConfirm === 'unshare'}
        title="取消共享？"
        message="取消后，其他同学的「共享题库」里将看不到这套题。已有的留言会保留，重新共享后还会显示。"
        confirmText="取消共享"
        danger
        busy={shareBusy}
        onCancel={() => setShareConfirm(null)}
        onConfirm={confirmShare}
      />
      <ConfirmDialog
        open={!!commentToDelete}
        title="删除这条留言？"
        message="删除后无法恢复。"
        confirmText="删除"
        danger
        busy={deletingComment}
        onCancel={() => setCommentToDelete(null)}
        onConfirm={confirmDeleteComment}
      />
      <ConfirmDialog
        open={!!qToDelete}
        title="删除这道题？"
        message="删除后所有人在这个题库里的这道题及其答题记录都会被移除，无法恢复。"
        confirmText="删除题目"
        danger
        busy={deletingQ}
        onCancel={() => setQToDelete(null)}
        onConfirm={confirmDeleteQuestion}
      />

      {editOpen ? (
        <div className="modal-backdrop" onClick={() => !editBusy && setEditOpen(false)}>
          <div className="alert alert-form" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="alert-body">
              <h3>编辑题库信息</h3>
              <label className="field">
                <span className="field-label">题库名称</span>
                <div className="field-box">
                  <input
                    type="text"
                    value={editTitle}
                    maxLength={60}
                    autoFocus
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="题库名称"
                  />
                </div>
              </label>
              <label className="field">
                <span className="field-label">科目（选填）</span>
                <div className="field-box">
                  <input
                    type="text"
                    value={editSubject}
                    maxLength={30}
                    onChange={(e) => setEditSubject(e.target.value)}
                    placeholder="例如：高等数学"
                  />
                </div>
              </label>
            </div>
            <div className="alert-actions">
              <button type="button" className="alert-btn" disabled={editBusy} onClick={() => setEditOpen(false)}>
                取消
              </button>
              <button type="button" className="alert-btn primary" disabled={editBusy} onClick={saveEdit}>
                {editBusy ? '保存中…' : '保存'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {qEditId != null && qEditDraft ? (
        <div className="modal-backdrop" onClick={() => !savingQ && (setQEditId(null), setPendingImages({}))}>
          <div className="qedit-modal card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="qedit-modal-head">
              <strong>编辑题目</strong>
              <button type="button" className="icon-btn subtle" aria-label="关闭" onClick={() => setQEditId(null)}>
                <Icon name="close" size={20} />
              </button>
            </div>
            <div className="qedit-modal-body">
              <QuestionEditor
                q={qEditDraft}
                index={0}
                images={{ ...(bank.images || {}), ...pendingImages }}
                onChange={(nq) => setQEditDraft(nq)}
                onAddImage={addEditorImage}
                onDelete={() => {
                  const target = questions.find((x) => x.id === qEditId)
                  setQEditId(null)
                  setQEditDraft(null)
                  setPendingImages({})
                  if (target) setQToDelete(target)
                }}
              />
            </div>
            <div className="qedit-modal-foot">
              <button type="button" className="btn btn-secondary" disabled={savingQ} onClick={() => { setQEditId(null); setPendingImages({}) }}>
                取消
              </button>
              <button type="button" className="btn btn-primary" disabled={savingQ} onClick={saveQuestionEdit}>
                {savingQ ? '保存中…' : '保存修改'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
