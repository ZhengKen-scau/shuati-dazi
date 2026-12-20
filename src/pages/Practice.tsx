import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Bank, PracticeMode, Question, QuestionStat, QuestionType } from '../types'
import type { PageProps } from '../pageTypes'
import {
  addSession,
  clearCheckpoint,
  dbMessage,
  getBank,
  getCheckpoint,
  getQuestions,
  listBankStats,
  logAnswerEvent,
  saveCheckpoint,
  saveStat,
} from '../lib/db'
import {
  ALL_TYPES,
  answerText,
  fillBlankCount,
  fillGroups,
  formatClock,
  formatDuration,
  gradeQuestion,
  isSubjectiveType,
  MODE_LABEL,
  percent,
  responseText,
  shuffle,
  TYPE_LABEL,
} from '../lib/utils'
import { ConfirmDialog, CopyQuestionButton, QuestionImage, Ring, Spinner, TypeChip } from '../components/ui'
import MathText, { ReadableMathText } from '../components/MathText'
import { Icon } from '../components/Icons'
import { buildExamPaper, formatPoints, type ExamPaper } from '../lib/exam'

interface AnswerState {
  response: string[] | string
  submitted: boolean
  correct: boolean | null
  revealed?: boolean
  unanswered?: boolean
}

const MODES: PracticeMode[] = ['order', 'random', 'wrong', 'star', 'exam', 'study']
const QUIZ_SCALES = [0.9, 1, 1.15, 1.3, 1.45]
const DESKTOP_MQ = '(hover: hover) and (pointer: fine)'

function emptyStat(qid: number, bankId: number): QuestionStat {
  return { question_id: qid, bank_id: bankId, correct_count: 0, wrong_count: 0, starred: false, last_result: null }
}

function hasResponseFor(q: Question, a?: AnswerState): boolean {
  if (!a) return false
  if (isSubjectiveType(q.type)) return true
  if (q.type === 'fill') {
    const arr = Array.isArray(a.response) ? (a.response as string[]) : [String(a.response ?? '')]
    return arr.some((v) => String(v ?? '').trim().length > 0)
  }
  if (Array.isArray(a.response)) return a.response.length > 0
  return String(a.response ?? '').trim().length > 0
}

export default function Practice({
  bankId,
  query,
  navigate,
  toast,
}: PageProps & { bankId: number; query: Record<string, string> }) {
  const mode: PracticeMode = (MODES as string[]).includes(query.mode) ? (query.mode as PracticeMode) : 'order'
  const typeFilter: QuestionType | null =
    query.type && (ALL_TYPES as string[]).includes(query.type) ? (query.type as QuestionType) : null

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [bank, setBank] = useState<Bank | null>(null)
  const [allQuestions, setAllQuestions] = useState<Question[]>([])
  const [queue, setQueue] = useState<Question[]>([])
  const [starredIds, setStarredIds] = useState<Set<number>>(new Set())
  const [idx, setIdx] = useState(0)
  const [navDir, setNavDir] = useState<'next' | 'prev' | 'jump'>('jump')
  const [examPaper, setExamPaper] = useState<ExamPaper | null>(null)
  const [quizScale, setQuizScale] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('st_quiz_scale'))
      if (QUIZ_SCALES.includes(v)) return v
    } catch {
      /* ignore */
    }
    return 1
  })
  const [isDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia(DESKTOP_MQ).matches)
  const [answers, setAnswers] = useState<Record<number, AnswerState>>({})
  const [finished, setFinished] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [finishing, setFinishing] = useState(false)
  const [exitOpen, setExitOpen] = useState(false)
  const [cardOpen, setCardOpen] = useState(false)
  const [exiting, setExiting] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(false)

  const statsRef = useRef<Map<number, QuestionStat>>(new Map())
  const answersRef = useRef<Record<number, AnswerState>>({})
  const feedbackRef = useRef<HTMLDivElement | null>(null)
  const fillRefs = useRef<Array<HTMLInputElement | null>>([])
  const swipeRef = useRef<HTMLDivElement | null>(null)
  const touchRef = useRef<{
    x: number
    y: number
    dx: number
    dy: number
    axis: null | 'x' | 'y'
    active: boolean
    t: number
  }>({ x: 0, y: 0, dx: 0, dy: 0, axis: null, active: false, t: 0 })
  const answerGridRef = useRef<HTMLDivElement | null>(null)
  const startedAtRef = useRef<number>(Date.now())
  const finishingRef = useRef(false)
  const savedErrRef = useRef(false)
  const examSubmittedRef = useRef(false)
  const bankRef = useRef<Bank | null>(null)
  const queueRef = useRef<Question[]>([])

  const goTo = useCallback(
    (nextIdx: number) => {
      if (nextIdx === idx) return
      setNavDir(nextIdx > idx ? 'next' : 'prev')
      setIdx(nextIdx)
    },
    [idx],
  )

  const changeScale = useCallback((dir: 1 | -1) => {
    setQuizScale((prev) => {
      const i = QUIZ_SCALES.indexOf(prev)
      const at = i < 0 ? QUIZ_SCALES.indexOf(1) : i
      const next = QUIZ_SCALES[Math.min(QUIZ_SCALES.length - 1, Math.max(0, at + dir))]
      try {
        localStorage.setItem('st_quiz_scale', String(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])

  useEffect(() => {
    bankRef.current = bank
  }, [bank])
  useEffect(() => {
    queueRef.current = queue
  }, [queue])

  const typeLabel = typeFilter ? TYPE_LABEL[typeFilter] : ''

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const b = await getBank(bankId)
      if (!b) {
        setLoadError('题库不存在或已被删除')
        return
      }
      const [qs, st] = await Promise.all([getQuestions(bankId), listBankStats(bankId)])
      const map = new Map<number, QuestionStat>()
      for (const s of st) map.set(s.question_id, s)
      statsRef.current = map
      setStarredIds(new Set(st.filter((s) => s.starred).map((s) => s.question_id)))
      setBank(b)
      setAllQuestions(qs)
      const cp = mode === 'exam' ? null : await getCheckpoint(bankId, mode, typeFilter || '').catch(() => null)
      let list: Question[]
      if (mode === 'exam') {
        let paper: ExamPaper | null = null
        try {
          const raw = sessionStorage.getItem(`st_exam_paper_${bankId}`)
          if (raw) {
            const parsed = JSON.parse(raw) as ExamPaper
            if (parsed && Array.isArray(parsed.items) && parsed.items.length) paper = parsed
          }
        } catch {
          paper = null
        }
        if (paper) {
          const byId = new Map(qs.map((q) => [q.id, q]))
          const picked = paper.items
            .map((it) => byId.get(Number(it.id)))
            .filter((q): q is Question => !!q)
          if (picked.length === paper.items.length) {
            list = picked
          } else {
            paper = null
            list = buildQueue(mode, qs, map, typeFilter, null)
          }
        } else {
          list = buildQueue(mode, qs, map, typeFilter, null)
        }
        setExamPaper(paper)
      } else {
        setExamPaper(null)
        list = buildQueue(mode, qs, map, typeFilter, cp?.question_order)
      }
      setQueue(list)
      if (!list.length) {
        setLoadError(
          mode === 'wrong'
            ? `目前没有${typeLabel}错题。先去刷几题，答错的题会自动收进错题本`
            : mode === 'star'
              ? `还没有收藏的${typeLabel ? typeLabel + '题目' : '题目'}。刷题时点右上角的星标就能收藏`
              : typeFilter
                ? `这个题库里还没有${typeLabel}`
                : '这个题库里还没有题目',
        )
        return
      }
      const now = Date.now()
      startedAtRef.current = now
      const restored: Record<number, AnswerState> = {}
      if (cp?.answers && typeof cp.answers === 'object') {
        for (const [k, v] of Object.entries(cp.answers)) {
          const qid = Number(k)
          if (!Number.isFinite(qid) || !v || typeof v !== 'object') continue
          restored[qid] = {
            response: Array.isArray(v.response) ? v.response.map(String) : String(v.response ?? ''),
            submitted: !!v.submitted,
            correct: v.correct === true ? true : v.correct === false ? false : null,
            ...(v.revealed ? { revealed: true } : {}),
            ...(v.unanswered ? { unanswered: true } : {}),
          }
        }
      }
      if (mode === 'exam') {
        setIdx(0)
      } else {
        const resumeIdx = cp?.question_id != null ? list.findIndex((item) => item.id === cp.question_id) : -1
        if (resumeIdx >= 0) {
          setIdx(resumeIdx)
          toast(`已从第 ${resumeIdx + 1} 题继续练习`, 'info')
        } else {
          setIdx(0)
        }
      }
      answersRef.current = restored
      setAnswers(restored)
      setFinished(false)
      setElapsed(0)
      finishingRef.current = false
      savedErrRef.current = false
      examSubmittedRef.current = false
      setExitOpen(false)
      setSubmitOpen(false)
    } catch (e: any) {
      setLoadError(dbMessage(e))
    } finally {
      setLoading(false)
    }
  }, [bankId, mode, typeFilter, typeLabel, toast])

  useEffect(() => {
    load()
  }, [load])

  // Remember the current question (debounced) so a later visit can resume from here.
  useEffect(() => {
    if (loading || finished || mode === 'exam' || !queue.length) return
    const item = queue[idx]
    if (!item) return
    const timer = window.setTimeout(() => {
      void saveCheckpoint(bankId, mode, typeFilter || '', item.id, idx, {
        answers: answersRef.current,
        order: mode === 'random' ? queue.map((q) => q.id) : undefined,
      }).catch(() => {})
    }, 350)
    return () => window.clearTimeout(timer)
  }, [idx, queue, answers, loading, finished, mode, typeFilter, bankId])

  // Timer
  useEffect(() => {
    if (loading || finished || !queue.length) return
    const timer = window.setInterval(() => {
      const sec = Math.floor((Date.now() - startedAtRef.current) / 1000)
      setElapsed(sec)
    }, 500)
    return () => window.clearInterval(timer)
  }, [loading, finished, queue.length])

  useEffect(() => {
    // Jump instantly so the card slide animation is not delayed by a smooth scroll.
    window.scrollTo(0, 0)
  }, [idx, finished])

  // When the answer sheet opens, centre the current question number so a 96-question
  // paper does not make the student scroll from number 1 every time.
  useEffect(() => {
    if (!cardOpen) return
    const timer = window.setTimeout(() => {
      const grid = answerGridRef.current
      const cell = grid?.querySelector(`[data-idx="${idx}"]`) as HTMLElement | null
      if (grid && cell) {
        grid.scrollTop = cell.offsetTop - grid.offsetTop - grid.clientHeight / 2 + cell.clientHeight / 2
      }
    }, 60)
    return () => window.clearTimeout(timer)
  }, [cardOpen, idx])

  useEffect(() => {
    if (!cardOpen && !exitOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCardOpen(false)
        setExitOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cardOpen, exitOpen])

  // Desktop keyboard shortcuts: Left/Right switch questions, Up/Down switch fill blanks, Enter advances after a graded choice.
  useEffect(() => {
    if (loading || finished || cardOpen || exitOpen || submitOpen) return
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase()
      if (e.isComposing || (e as KeyboardEvent & { keyCode?: number }).keyCode === 229) return
      const editable =
        !!target && (tag === 'input' || tag === 'textarea' || tag === 'select' || !!target.isContentEditable)
      const multiLine = tag === 'textarea' || tag === 'select' || !!target?.isContentEditable

      // Up/Down only move between blanks in a multi-blank fill-in question.
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const current = queue[idx]
        if (!current || current.type !== 'fill' || answersRef.current[current.id]?.submitted) return
        const blanks = fillBlankCount(current)
        if (blanks <= 1) return
        const curBlank =
          tag === 'input' && target?.classList.contains('fill-input')
            ? fillRefs.current.findIndex((el) => el === target)
            : -1
        const nextBlank =
          e.key === 'ArrowDown'
            ? curBlank < 0 ? 0 : Math.min(blanks - 1, curBlank + 1)
            : curBlank <= 0 ? 0 : curBlank - 1
        e.preventDefault()
        fillRefs.current[nextBlank]?.focus()
        return
      }
      // Left/Right still switch questions even when a fill-in input is auto-focused.
      if (!multiLine && e.key === 'ArrowLeft') {
        if (idx > 0) {
          e.preventDefault()
          goTo(idx - 1)
        }
        return
      }
      if (!multiLine && e.key === 'ArrowRight') {
        if (idx < queue.length - 1) {
          e.preventDefault()
          goTo(idx + 1)
        }
        return
      }
      if (e.key === 'Enter') {
        if (editable) return
        const current = queue[idx]
        if (!current || current.type === 'fill' || isSubjectiveType(current.type) || mode === 'study') return
        if (!answersRef.current[current.id]?.submitted) return
        if (idx < queue.length - 1) {
          e.preventDefault()
          goTo(idx + 1)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [idx, queue, loading, finished, cardOpen, exitOpen, submitOpen, goTo, mode])

  // Desktop: put focus straight into the first blank of a fill-in question.
  useEffect(() => {
    if (loading || finished) return
    const current = queue[idx]
    if (!current || current.type !== 'fill' || mode === 'study') return
    if (answersRef.current[current.id]?.submitted) return
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const timer = window.setTimeout(() => {
      fillRefs.current[0]?.focus({ preventScroll: true })
    }, 130)
    return () => window.clearTimeout(timer)
  }, [idx, queue, loading, finished, mode])

  // Bring the answer/explanation panel into view once a question is submitted
  useEffect(() => {
    if (mode === 'exam' || mode === 'study' || finished) return
    const current = queue[idx]
    if (!current) return
    if (answers[current.id]?.submitted && feedbackRef.current) {
      const timer = window.setTimeout(() => {
        feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 90)
      return () => window.clearTimeout(timer)
    }
  }, [answers, idx, queue, mode, finished])

  const examTotalSec = examPaper?.durationMin ? examPaper.durationMin * 60 : queue.length * 60
  const timeLeft = Math.max(0, examTotalSec - elapsed)

  const patchAnswer = (qid: number, next: AnswerState) => {
    answersRef.current = { ...answersRef.current, [qid]: next }
    setAnswers(answersRef.current)
  }

  const updateStat = useCallback(
    async (qid: number, correct: boolean | null, mutate?: (s: QuestionStat) => QuestionStat) => {
      const prev = statsRef.current.get(qid) ?? emptyStat(qid, bankId)
      let next: QuestionStat = { ...prev }
      if (mutate) {
        next = mutate(next)
      } else if (correct !== null) {
        next = {
          ...prev,
          correct_count: prev.correct_count + (correct ? 1 : 0),
          wrong_count: prev.wrong_count + (correct ? 0 : 1),
          last_result: correct,
        }
        void logAnswerEvent(qid, bankId, correct)
      }
      statsRef.current.set(qid, next)
      try {
        const saved = await saveStat(next)
        if (saved) statsRef.current.set(qid, saved)
      } catch (e: any) {
        if (!savedErrRef.current) {
          savedErrRef.current = true
          toast(`进度保存失败：${dbMessage(e)}`, 'error')
        }
      }
      return next
    },
    [bankId, toast],
  )

  const submitAnswer = useCallback(
    (q: Question, response: string[] | string, self?: boolean | null) => {
      const cur = answersRef.current[q.id]
      if (cur?.submitted) return
      const correct = gradeQuestion(q, response, self)
      patchAnswer(q.id, {
        ...(cur || {}),
        response,
        submitted: true,
        correct,
      })
      if (correct !== null) updateStat(q.id, correct)
    },
    [updateStat],
  )

  function onOption(q: Question, key: string) {
    const cur = answersRef.current[q.id]
    if (cur?.submitted) return
    const selected = Array.isArray(cur?.response) ? cur!.response : []
    if (q.type === 'multiple') {
      const next = selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]
      patchAnswer(q.id, { response: next, submitted: false, correct: null })
      return
    }
    if (mode === 'exam') {
      patchAnswer(q.id, { response: [key], submitted: false, correct: null })
      return
    }
    submitAnswer(q, [key])
  }

  function currentFillArray(q: Question): string[] {
    const n = fillBlankCount(q)
    const cur = answersRef.current[q.id]?.response
    const arr: string[] = Array.isArray(cur) ? (cur as unknown[]).map((v) => String(v ?? '')) : []
    while (arr.length < n) arr.push('')
    return arr.slice(0, n)
  }

  function submitCurrent() {
    const q = queue[idx]
    if (!q) return
    const cur = answersRef.current[q.id]
    if (!cur) return
    if (q.type === 'multiple') {
      const sel = Array.isArray(cur.response) ? cur.response : []
      if (!sel.length) return
      submitAnswer(q, sel)
    } else if (q.type === 'fill') {
      const arr = currentFillArray(q)
      if (!arr.some((v) => v.trim())) return
      submitAnswer(q, arr)
    }
  }

  // Desktop choice shortcuts: number / A-D keys pick an option; Enter submits a multi-select answer.
  useEffect(() => {
    if (loading || finished || cardOpen || exitOpen || submitOpen) return
    if (!window.matchMedia(DESKTOP_MQ).matches) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.isComposing || (e as KeyboardEvent & { keyCode?: number }).keyCode === 229) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase()
      if (tag === 'textarea' || tag === 'select' || target?.isContentEditable) return
      const current = queue[idx]
      if (e.key === 'Enter') {
        if (tag === 'input' || !current || current.type !== 'multiple' || mode === 'study' || mode === 'exam') return
        const st = answersRef.current[current.id]
        if (st?.submitted) return
        const sel = Array.isArray(st?.response) ? (st!.response as string[]) : []
        if (sel.length) {
          e.preventDefault()
          submitAnswer(current, sel)
        }
        return
      }
      if (e.key.length !== 1 || !/^[1-9a-zA-Z]$/.test(e.key)) return
      if (!current || !current.options?.length || mode === 'study') return
      if (answersRef.current[current.id]?.submitted) return
      let picked: (typeof current.options)[number] | undefined
      if (/^[1-9]$/.test(e.key)) picked = current.options[Number(e.key) - 1]
      else picked = current.options.find((o) => o.key.toLowerCase() === e.key.toLowerCase())
      if (!picked) return
      e.preventDefault()
      onOption(current, picked.key)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [idx, queue, loading, finished, cardOpen, exitOpen, submitOpen, mode, submitAnswer])

  async function toggleStar() {
    const q = queue[idx]
    if (!q) return
    const next = !starredIds.has(q.id)
    setStarredIds((prev) => {
      const s = new Set(prev)
      if (next) s.add(q.id)
      else s.delete(q.id)
      return s
    })
    await updateStat(q.id, null, (s) => ({ ...s, starred: next }))
  }

  const finish = useCallback(async () => {
    if (finishingRef.current || examSubmittedRef.current) return
    finishingRef.current = true
    examSubmittedRef.current = true
    setFinished(true)
    setFinishing(true)
    if (mode !== 'exam') void clearCheckpoint(bankId, mode, typeFilter || '').catch(() => {})
    setExitOpen(false)
    setSubmitOpen(false)

    const qs = queueRef.current
    const finalAnswers: Record<number, AnswerState> = { ...answersRef.current }

    if (mode === 'exam') {
      for (const q of qs) {
        const a = finalAnswers[q.id]
        if (isSubjectiveType(q.type)) {
          finalAnswers[q.id] = { ...(a || { response: '' }), submitted: true, correct: null, revealed: true }
          continue
        }
        if (!hasResponseFor(q, a)) {
          finalAnswers[q.id] = {
            response: Array.isArray(a?.response) ? (a!.response as string[]) : '',
            submitted: true,
            correct: false,
            unanswered: true,
          }
          continue
        }
        const c = gradeQuestion(q, a!.response)
        finalAnswers[q.id] = { ...a!, submitted: true, correct: c }
        if (c !== null) await updateStat(q.id, c)
      }
      answersRef.current = finalAnswers
      setAnswers(finalAnswers)
    }

    const pendingEssay = qs.filter((q) => isSubjectiveType(q.type) && finalAnswers[q.id]?.correct === null).length
    const evaluated = qs.filter((q) => {
      const a = finalAnswers[q.id]
      return a && a.submitted && a.correct !== null
    }).length
    const correctCount = qs.filter((q) => finalAnswers[q.id]?.submitted && finalAnswers[q.id]?.correct === true).length
    const duration = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000))
    setElapsed(duration)

    const sessionTotal = mode === 'exam' ? qs.length - pendingEssay : evaluated
    const shouldRecord = evaluated > 0 && sessionTotal > 0
    if (shouldRecord) {
      try {
        await addSession({
          bank_id: bankId,
          bank_title: bankRef.current?.title ?? null,
          mode: typeFilter ? `${mode}:${typeFilter}` : mode,
          total: sessionTotal,
          correct: correctCount,
          duration_sec: duration,
        })
      } catch (e: any) {
        toast(`练习记录没保存上：${dbMessage(e)}`, 'error')
      }
    }
    setFinishing(false)
    finishingRef.current = false
  }, [bankId, mode, typeFilter, toast, updateStat])

  // Auto-submit exam on timeout
  useEffect(() => {
    if (mode === 'exam' && !loading && !finished && queue.length > 0 && timeLeft <= 0) {
      finish()
    }
  }, [mode, loading, finished, queue.length, timeLeft, finish])

  async function exitPractice(keepCheckpoint: boolean) {
    if (exiting) return
    setExiting(true)
    if (mode !== 'exam') {
      try {
        if (keepCheckpoint && queue[idx]) {
          await saveCheckpoint(bankId, mode, typeFilter || '', queue[idx].id, idx, {
            answers: answersRef.current,
            order: mode === 'random' ? queue.map((q) => q.id) : undefined,
          })
        } else {
          await clearCheckpoint(bankId, mode, typeFilter || '')
        }
      } catch {
        /* best effort */
      }
    }
    setExiting(false)
    setExitOpen(false)
    setCardOpen(false)
    navigate(`/bank/${bankId}`)
  }

  function goNext() {
    if (idx < queue.length - 1) goTo(idx + 1)
    else finish()
  }

  function requestSubmitExam() {
    const unanswered = queue.filter((q) => {
      if (isSubjectiveType(q.type)) return false
      return !hasResponseFor(q, answersRef.current[q.id])
    }).length
    if (unanswered > 0) setSubmitOpen(true)
    else finish()
  }

  function resetRound() {
    if (mode !== 'exam') void clearCheckpoint(bankId, mode, typeFilter || '').catch(() => {})
    let list: Question[]
    if (mode === 'exam') {
      if (examPaper?.blueprint?.length) {
        const nextPaper = buildExamPaper(examPaper.blueprint, allQuestions, examPaper.durationMin)
        setExamPaper(nextPaper)
        try {
          sessionStorage.setItem(`st_exam_paper_${bankId}`, JSON.stringify(nextPaper))
        } catch {
          /* ignore */
        }
        const byId = new Map(allQuestions.map((q) => [q.id, q]))
        list = nextPaper.items.map((it) => byId.get(Number(it.id))).filter((q): q is Question => !!q)
      } else {
        list = shuffle(allQuestions).slice(0, Math.min(allQuestions.length, 20))
      }
    } else {
      list = typeFilter ? allQuestions.filter((q) => q.type === typeFilter) : allQuestions
      if (mode === 'random') list = shuffle(list)
      if (mode === 'wrong') {
        list = list.filter((q) => statsRef.current.get(q.id)?.last_result === false)
      }
      if (mode === 'star') {
        list = list.filter((q) => statsRef.current.get(q.id)?.starred)
      }
    }
    if (!list.length) {
      toast(mode === 'wrong' ? '错题已经全部消灭啦' : '没有可练习的题目了', 'info')
      navigate(`/bank/${bankId}`)
      return
    }
    const now = Date.now()
    startedAtRef.current = now
    setQueue(list)
    setNavDir('jump')
    setIdx(0)
    answersRef.current = {}
    setAnswers({})
    setFinished(false)
    setElapsed(0)
    finishingRef.current = false
    examSubmittedRef.current = false
  }

  // Review stats (exam papers use weighted points per question)
  const examScores = useMemo(() => {
    const m = new Map<number, number>()
    if (examPaper?.items?.length) {
      for (const it of examPaper.items) m.set(Number(it.id), Number(it.score) || 0)
    }
    return m
  }, [examPaper])

  const review = useMemo(() => {
    const evaluated = queue.filter((q) => {
      const a = answers[q.id]
      return a && a.submitted && a.correct !== null
    }).length
    const pendingEssay = queue.filter(
      (q) => isSubjectiveType(q.type) && answers[q.id]?.submitted && answers[q.id]?.correct === null,
    ).length
    const correct = queue.filter((q) => answers[q.id]?.submitted && answers[q.id]?.correct === true).length
    const wrong = queue.filter((q) => answers[q.id]?.submitted && answers[q.id]?.correct === false).length
    const skipped = queue.length - evaluated - pendingEssay
    const denom = Math.max(1, evaluated)
    let earned = 0
    let totalScore = 0
    if (mode === 'exam') {
      for (const q of queue) {
        const w = examScores.get(q.id) ?? 1
        totalScore += w
        const a = answers[q.id]
        if (a?.submitted && a.correct === true) earned += w
      }
    }
    const score =
      mode === 'exam'
        ? totalScore > 0
          ? Math.round((earned / totalScore) * 100)
          : 0
        : percent(correct, denom)
    return {
      evaluated,
      pendingEssay,
      correct,
      wrong,
      skipped,
      pending: pendingEssay,
      score,
      earned: Math.round(earned * 100) / 100,
      totalScore: Math.round(totalScore * 100) / 100,
    }
  }, [queue, answers, mode, examScores])

  const live = useMemo(() => {
    let graded = 0
    let correct = 0
    let answered = 0
    for (const item of queue) {
      const st = answers[item.id]
      if (!st) continue
      if (st.submitted || hasResponseFor(item, st)) answered += 1
      if (st.submitted && st.correct !== null) {
        graded += 1
        if (st.correct) correct += 1
      }
    }
    const acc = graded ? Math.round((correct / graded) * 100) : null
    return { graded, correct, answered, acc }
  }, [queue, answers])

  if (loading) {
    return (
      <div className="quiz-page">
        <div className="quiz-loading">
          <Spinner size={30} color="var(--blue)" />
          <span>正在准备题目…</span>
        </div>
      </div>
    )
  }

  const modeLabel = typeFilter ? `${MODE_LABEL[mode]} · ${typeLabel}` : MODE_LABEL[mode]
  const orderLink = `/practice/${bankId}?mode=order${typeFilter ? `&type=${typeFilter}` : ''}&t=${Date.now()}`

  if (loadError || !bank) {
    return (
      <div className="quiz-page">
        <div className="quiz-error card">
          <Icon name="alert" size={34} color="var(--orange)" />
          <h2>{mode === 'wrong' || mode === 'star' || typeFilter ? '暂时没有题目' : '打不开这个题库'}</h2>
          <p>{loadError || '题库不存在或已被删除'}</p>
          <div className="stack-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={() => navigate(`/bank/${bankId}`)}>
              返回题库
            </button>
            {(mode === 'wrong' || mode === 'star' || typeFilter) && (
              <button type="button" className="btn btn-secondary btn-block" onClick={() => navigate(orderLink)}>
                去顺序练习
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ---------- Result / Review view ----------
  if (finished) {
    const tone = review.score >= 80 ? 'good' : review.score >= 60 ? 'mid' : 'low'
    const toneColor = tone === 'good' ? 'var(--green)' : tone === 'mid' ? 'var(--orange)' : 'var(--red)'
    return (
      <div className="page result-page">
        <div className="container narrow page-enter">
          <div className="result-hero">
            <Ring value={Math.min(100, Math.max(0, review.score)) / 100} size={142} stroke={12} color={toneColor}>
              <span className="result-score">
                {mode === 'exam' ? formatPoints(review.earned) : `${review.score}%`}
              </span>
              <span className="result-sub">
                {mode === 'exam' ? `/ ${formatPoints(review.totalScore)} 分` : '正确率'}
              </span>
            </Ring>
            <h1>{mode === 'exam' ? '模拟考试完成' : '这轮练习完成'}</h1>
            <p>
              {bank.title} · {modeLabel}
              {mode === 'exam' && review.totalScore > 0 ? ` · 满分 ${formatPoints(review.totalScore)} 分` : ''}
            </p>
            <div className="result-stats">
              <div><b className="c-green">{review.correct}</b><span>答对</span></div>
              <div><b className="c-red">{review.wrong}</b><span>答错</span></div>
              <div><b>{review.pending + review.skipped}</b><span>没算分</span></div>
              <div><b>{formatDuration(elapsed)}</b><span>用时</span></div>
            </div>
            {finishing ? <p className="center-hint">正在保存练习记录…</p> : null}
            <div className="result-actions">
              <button type="button" className="btn btn-primary" onClick={resetRound}>
                <Icon name="refresh" size={19} />
                再来一遍
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => navigate(`/bank/${bankId}`)}>
                返回题库
              </button>
              {review.wrong > 0 ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigate(`/practice/${bankId}?mode=wrong${typeFilter ? `&type=${typeFilter}` : ''}&t=${Date.now()}`)}
                >
                  重练错题
                </button>
              ) : null}
            </div>
          </div>

          <div className="section">
            <div className="section-head">
              <h2>逐题解析</h2>
              <span className="section-note">对照答案和解析，弄懂每一道题</span>
            </div>
            <div className="review-list">
              {queue.map((q, i) => {
                const a = answers[q.id]
                const ok = a?.submitted && a.correct === true
                const bad = a?.submitted && a.correct === false
                const pending = a?.submitted && a.correct === null
                const selected = Array.isArray(a?.response) ? (a!.response as string[]) : []
                const stateClass = ok ? 'ok' : bad ? 'bad' : 'neutral'
                const subjective = isSubjectiveType(q.type)
                return (
                  <div key={q.id} className={`review-card ${stateClass}`}>
                    <div className="review-head">
                      <span className="q-num">{i + 1}</span>
                      <TypeChip type={q.type} />
                      {mode === 'exam' ? (
                        <span className="q-score-badge">{formatPoints(examScores.get(q.id) ?? 1)} 分</span>
                      ) : null}
                      {q.is_hot ? (
                        <span className="hot-badge">
                          <Icon name="flame" size={12} />
                          高频
                        </span>
                      ) : null}
                      <span className={`review-status ${stateClass}`}>
                        {ok ? (subjective ? '你选了答对' : '答对') : bad ? (a?.unanswered ? '未作答' : subjective ? '你选了没答对' : '答错') : pending ? '等你判分' : '未作答'}
                      </span>
                      <CopyQuestionButton q={q} images={bank.images} toast={toast} />
                    </div>
                    <div className="review-stem">
                      <MathText text={q.stem} />
                    </div>
                    <QuestionImage images={bank.images} imageKey={q.image_key} />

                    {q.options.length > 0 ? (
                      <ul className="opt-static review-opts">
                        {q.options.map((o) => {
                          const isAns = q.answer.includes(o.key)
                          const isSel = selected.includes(o.key)
                          return (
                            <li key={o.key} className={`${isAns ? 'right' : ''} ${isSel && !isAns ? 'wrong' : ''}`}>
                              <span className="opt-key">{q.type === 'judge' ? (o.key === 'T' ? '对' : '错') : o.key}</span>
                              <span>
                                <MathText text={o.text} />
                              </span>
                              {isAns ? <span className="opt-flag right">正确答案</span> : isSel ? <span className="opt-flag wrong">你的选择</span> : null}
                            </li>
                          )
                        })}
                      </ul>
                    ) : null}

                    <div className="review-answers">
                      <div>
                        <span>你的答案</span>
                        <b>
                          <MathText
                            text={
                              subjective
                                ? a?.correct === true
                                  ? '你选了：答对'
                                  : a?.correct === false
                                    ? '你选了：没答对'
                                    : '等你判分'
                                : a?.submitted
                                  ? responseText(q, a.response)
                                  : '未作答'
                            }
                          />
                        </b>
                      </div>
                      <div>
                        <span>正确答案</span>
                        <b className="c-green">
                          <ReadableMathText text={answerText(q)} />
                        </b>
                      </div>
                    </div>

                    {subjective && a?.submitted && a.correct === null ? (
                      <div className="self-grade">
                        <span>对照参考答案，给自己评一下：</span>
                        <div>
                          <button
                            type="button"
                            className="btn btn-success-soft btn-sm"
                            onClick={() => {
                              patchAnswer(q.id, { ...a, correct: true })
                              updateStat(q.id, true)
                            }}
                          >
                            我答对了
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-sm"
                            onClick={() => {
                              patchAnswer(q.id, { ...a, correct: false })
                              updateStat(q.id, false)
                            }}
                          >
                            没答对
                          </button>
                        </div>
                      </div>
                    ) : null}

                    <div className="explain-block">
                      <span className="explain-label">解析</span>
                      <p>
                        {q.explanation?.trim() ? <ReadableMathText text={q.explanation} /> : '这道题暂时没有解析'}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ---------- Quiz view ----------
  const q = queue[idx]
  const a = answers[q.id]
  const submitted = !!a?.submitted
  const subjective = isSubjectiveType(q.type)
  const selected = Array.isArray(a?.response) ? (a!.response as string[]) : []
  const blankCount = q.type === 'fill' ? Math.max(1, fillBlankCount(q)) : 0
  const fillValues: string[] = q.type === 'fill' ? currentFillArray(q) : []
  const fillFilledAny = fillValues.some((v) => v.trim().length > 0)
  const isStarred = starredIds.has(q.id)
  const answeredCount = Object.values(answers).filter((x) => {
    if (x.submitted) return true
    if (Array.isArray(x.response)) return x.response.some((v) => String(v ?? '').trim().length > 0)
    return (x.response || '').trim().length > 0
  }).length
  const progressPct = Math.round(((idx + (submitted ? 1 : 0)) / queue.length) * 100)

  let primary: React.ReactNode = null
  if (mode === 'study') {
    const last = idx >= queue.length - 1
    primary = (
      <button
        type="button"
        className="btn btn-primary quiz-next"
        onClick={() => {
          if (!last) {
            goTo(idx + 1)
          } else {
            toast('背题完成，去刷题模式检验一下吧', 'success')
            navigate(`/bank/${bankId}`)
          }
        }}
      >
        {last ? '完成背题' : '下一题'}
        <Icon name={last ? 'check' : 'arrowRight'} size={19} />
      </button>
    )
  } else if (mode === 'exam') {
    if (idx < queue.length - 1) {
      primary = (
        <button type="button" className="btn btn-primary quiz-next" onClick={goNext}>
          下一题
          <Icon name="arrowRight" size={19} />
        </button>
      )
    } else {
      primary = (
        <button type="button" className="btn btn-exam quiz-next" onClick={requestSubmitExam} disabled={finishing}>
          {finishing ? <Spinner size={18} color="#fff" /> : <Icon name="check" size={19} />}
          {finishing ? '统计中…' : '交卷'}
        </button>
      )
    }
  } else if (submitted) {
    primary = (
      <button type="button" className="btn btn-primary quiz-next" onClick={goNext} disabled={finishing}>
        {idx < queue.length - 1 ? '下一题' : finishing ? '统计中…' : '完成练习'}
        {idx < queue.length - 1 ? <Icon name="arrowRight" size={19} /> : null}
      </button>
    )
  } else if (q.type === 'multiple') {
    primary = (
      <button type="button" className="btn btn-primary quiz-next" disabled={selected.length === 0} onClick={submitCurrent}>
        确认答案
      </button>
    )
  } else if (q.type === 'fill') {
    primary = (
      <button type="button" className="btn btn-primary quiz-next" disabled={!fillFilledAny} onClick={submitCurrent}>
        确认答案
      </button>
    )
  } else {
    primary = (
      <span className="quiz-hint-inline">
        {subjective ? (q.type === 'term' ? '点「查看答案」对一下，再选答对或没答对' : '点「查看答案」对一下，再选答对或没答对') : '点击选项作答'}
      </span>
    )
  }

  const stemFont = q.stem.length > 180

  // Mobile: swipe horizontally on the question card to move between questions.
  function onSwipeStart(e: React.TouchEvent) {
    if (e.touches.length !== 1 || loading || finished || cardOpen || exitOpen || submitOpen) return
    const target = e.target as HTMLElement | null
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
    const t = e.touches[0]
    touchRef.current = { x: t.clientX, y: t.clientY, dx: 0, dy: 0, axis: null, active: true, t: Date.now() }
  }

  function onSwipeMove(e: React.TouchEvent) {
    const st = touchRef.current
    if (!st.active || e.touches.length !== 1) return
    const t = e.touches[0]
    st.dx = t.clientX - st.x
    st.dy = t.clientY - st.y
    if (!st.axis) {
      if (Math.abs(st.dx) < 8 && Math.abs(st.dy) < 8) return
      st.axis = Math.abs(st.dx) > Math.abs(st.dy) * 1.25 ? 'x' : 'y'
      if (st.axis === 'x') {
        const card = swipeRef.current?.querySelector('.quiz-card') as HTMLElement | null
        if (card) card.style.animation = 'none'
      }
    }
    if (st.axis !== 'x') return
    let dx = st.dx
    if ((dx < 0 && idx >= queue.length - 1) || (dx > 0 && idx <= 0)) dx *= 0.22
    const card = swipeRef.current?.querySelector('.quiz-card') as HTMLElement | null
    if (card) {
      card.style.transition = 'none'
      card.style.transform = `translate3d(${dx}px, 0, 0)`
      card.style.opacity = String(Math.max(0.55, 1 - Math.abs(dx) / 720))
    }
    if (e.cancelable) e.preventDefault()
  }

  function onSwipeEnd() {
    const st = touchRef.current
    if (!st.active) {
      return
    }
    st.active = false
    const card = swipeRef.current?.querySelector('.quiz-card') as HTMLElement | null
    const elapsed = Math.max(1, Date.now() - st.t)
    const dx = st.dx
    const speed = Math.abs(dx) / elapsed
    const wantNext = st.axis === 'x' && dx < 0 && (dx < -60 || (dx < -28 && speed > 0.45))
    const wantPrev = st.axis === 'x' && dx > 0 && (dx > 60 || (dx > 28 && speed > 0.45))
    if (card) card.style.animation = ''
    if (wantNext && idx < queue.length - 1) {
      if (card) {
        card.style.transition = ''
        card.style.transform = ''
        card.style.opacity = ''
      }
      goTo(idx + 1)
      return
    }
    if (wantPrev && idx > 0) {
      if (card) {
        card.style.transition = ''
        card.style.transform = ''
        card.style.opacity = ''
      }
      goTo(idx - 1)
      return
    }
    if (card) {
      card.style.transition = 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease'
      card.style.transform = 'translate3d(0, 0, 0)'
      card.style.opacity = '1'
      window.setTimeout(() => {
        if (card.isConnected) {
          card.style.transition = ''
          card.style.transform = ''
          card.style.opacity = ''
        }
      }, 190)
    }
  }

  function onFillKeyDown(e: React.KeyboardEvent<HTMLInputElement>, blankIndex: number) {
    if (e.key !== 'Enter') return
    if (e.nativeEvent.isComposing || (e.nativeEvent as any).keyCode === 229) return
    e.preventDefault()
    if (mode === 'exam') {
      if (idx < queue.length - 1) goNext()
      else (e.target as HTMLInputElement).blur()
      return
    }
    if (submitted) {
      goNext()
      return
    }
    const arr = currentFillArray(q)
    const emptyIdx = arr.findIndex((v) => !v.trim())
    if (emptyIdx >= 0) {
      fillRefs.current[emptyIdx]?.focus()
      return
    }
    if (arr.some((v) => v.trim())) submitAnswer(q, arr)
  }

  return (
    <div className="quiz-page" style={{ '--quiz-scale': quizScale } as React.CSSProperties}>
      <div className="quiz-topbar">
        <button type="button" className="icon-btn" aria-label="退出练习" onClick={() => setExitOpen(true)}>
          <Icon name="close" size={22} />
        </button>
        <div className="quiz-top-mid">
          <span className="quiz-mode">{modeLabel}</span>
          <span className="quiz-count">{idx + 1} / {queue.length}</span>
        </div>
        <div className="quiz-top-actions">
          <div className="quiz-size-ctl" role="group" aria-label="调整题目显示大小">
            <button
              type="button"
              className="quiz-size-btn"
              aria-label="缩小题目"
              disabled={quizScale <= QUIZ_SCALES[0]}
              onClick={() => changeScale(-1)}
            >
              A−
            </button>
            <button
              type="button"
              className="quiz-size-btn"
              aria-label="放大题目"
              disabled={quizScale >= QUIZ_SCALES[QUIZ_SCALES.length - 1]}
              onClick={() => changeScale(1)}
            >
              A+
            </button>
          </div>
          <button type="button" className="icon-btn" aria-label="打开答题卡" onClick={() => setCardOpen(true)}>
            <Icon name="list" size={21} />
          </button>
          {mode === 'exam' ? (
            <span className={`quiz-timer ${timeLeft <= 60 ? 'urgent' : ''}`}>
              <Icon name="clock" size={16} />
              {formatClock(timeLeft)}
            </span>
          ) : (
            <button
              type="button"
              className={`icon-btn star-btn ${isStarred ? 'on' : ''}`}
              aria-label={isStarred ? '取消收藏' : '收藏这道题'}
              onClick={toggleStar}
            >
              <Icon name={isStarred ? 'starFill' : 'star'} size={22} />
            </button>
          )}
        </div>
      </div>
      <div className="quiz-progress">
        <span style={{ width: `${Math.max(2, progressPct)}%` }} />
      </div>

      <div className="container quiz-container">
        <div
          className="quiz-swipe"
          ref={swipeRef}
          onTouchStart={onSwipeStart}
          onTouchMove={onSwipeMove}
          onTouchEnd={onSwipeEnd}
          onTouchCancel={onSwipeEnd}
        >
        <div className={`quiz-card card quiz-enter-${navDir}`} key={q.id}>
          <div className="quiz-card-head">
            <div className="quiz-head-chips">
              <TypeChip type={q.type} />
              {mode === 'exam' ? (
                <span className="q-score-badge">本题 {formatPoints(examScores.get(q.id) ?? 1)} 分</span>
              ) : null}
              {q.is_hot ? (
                <span className="hot-badge">
                  <Icon name="flame" size={12} />
                  高频
                </span>
              ) : null}
              {q.type === 'multiple' && !submitted && mode !== 'exam' ? <span className="quiz-tip">选出所有正确选项</span> : null}
              {mode === 'exam' && q.type === 'multiple' ? <span className="quiz-tip">多选题</span> : null}
              {subjective && mode !== 'exam' && mode !== 'study' ? <span className="quiz-tip">不用输入，直接查看答案</span> : null}
            </div>
            <div className="quiz-head-tools">
              {mode !== 'study' ? (
                <span
                  className={`live-stat live-stat-slot ${
                    mode === 'exam' || live.acc === null
                      ? ''
                      : live.acc >= 80
                        ? 'good'
                        : live.acc >= 60
                          ? 'mid'
                          : 'bad'
                  }`}
                >
                  {mode === 'exam' ? (
                    <>已答 {live.answered}/{queue.length}</>
                  ) : (
                    <>
                      <Icon name="target" size={13} />
                      本轮正确率 {live.acc === null ? '—' : `${live.acc}%`}
                    </>
                  )}
                </span>
              ) : null}
              <CopyQuestionButton q={q} images={bank.images} toast={toast} />
            </div>
          </div>

          <h2 className={`quiz-stem ${stemFont ? 'long' : ''}`}>
            <MathText text={q.stem} />
          </h2>
          <QuestionImage images={bank.images} imageKey={q.image_key} />

          {q.type === 'fill' && mode !== 'study' && (
            <div className={`fill-wrap ${blankCount > 1 ? 'multi' : ''}`}>
              {blankCount > 1 ? (
                <div className="fill-list">
                  {fillValues.map((val, bi) => (
                    <div className="fill-item" key={bi}>
                      <span className="fill-no">第{bi + 1}空</span>
                      <input
                        ref={(el) => {
                          fillRefs.current[bi] = el
                        }}
                        className={`fill-input ${submitted ? (a?.correct ? 'right' : a?.correct === false ? 'wrong' : '') : ''}`}
                        type="text"
                        placeholder={`输入第 ${bi + 1} 空的答案`}
                        value={val}
                        readOnly={submitted}
                        onChange={(e) => {
                          const cur = answersRef.current[q.id]
                          const arr = currentFillArray(q)
                          arr[bi] = e.target.value
                          patchAnswer(q.id, { response: arr, submitted: false, correct: null, revealed: cur?.revealed })
                        }}
                        onKeyDown={(e) => onFillKeyDown(e, bi)}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <input
                  ref={(el) => {
                    fillRefs.current[0] = el
                  }}
                  className={`fill-input ${submitted ? (a?.correct ? 'right' : a?.correct === false ? 'wrong' : '') : ''}`}
                  type="text"
                  placeholder="在这里输入你的答案"
                  value={fillValues[0] || ''}
                  readOnly={submitted}
                  onChange={(e) => {
                    const cur = answersRef.current[q.id]
                    const arr = currentFillArray(q)
                    arr[0] = e.target.value
                    patchAnswer(q.id, { response: arr, submitted: false, correct: null, revealed: cur?.revealed })
                  }}
                  onKeyDown={(e) => onFillKeyDown(e, 0)}
                />
              )}
              {mode !== 'exam' && !submitted ? (
                <p className="fill-tip">
                  {isDesktop
                    ? blankCount > 1
                      ? '按回车跳到下一个空，填完按回车确认'
                      : '输入后按回车，或点「确认答案」就行'
                    : blankCount > 1
                      ? '填完所有空，点下方「确认答案」'
                      : '填完点下方「确认答案」'}
                </p>
              ) : null}
            </div>
          )}

          {q.options.length > 0 && (
            <div className="opt-list" role="group" aria-label="选项">
              {q.options.map((o) => {
                const isSel = selected.includes(o.key)
                const isAns = q.answer.includes(o.key)
                let stateClass = ''
                if (mode === 'study') {
                  if (q.answer.length > 0 && isAns) stateClass = 'correct'
                } else if (submitted) {
                  if (q.answer.length > 0) {
                    if (isAns) stateClass = 'correct'
                    else if (isSel) stateClass = 'wrong'
                  } else if (isSel) {
                    stateClass = 'selected'
                  }
                } else if (isSel) {
                  stateClass = 'selected'
                }
                return (
                  <button
                    type="button"
                    key={o.key}
                    className={`opt-row ${stateClass}`}
                    disabled={submitted || mode === 'study'}
                    onClick={() => onOption(q, o.key)}
                  >
                    <span className="opt-badge">{q.type === 'judge' ? (o.key === 'T' ? '对' : '错') : o.key}</span>
                    <span className="opt-text">
                      <MathText text={o.text} />
                    </span>
                    {mode === 'study' && isAns && q.answer.length > 0 ? (
                      <span className="opt-mark correct"><Icon name="check" size={18} /></span>
                    ) : null}
                    {submitted && isAns && q.answer.length > 0 ? (
                      <span className="opt-mark correct"><Icon name="check" size={18} /></span>
                    ) : null}
                    {submitted && isSel && !isAns ? (
                      <span className="opt-mark wrong"><Icon name="close" size={18} /></span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          )}

          {mode === 'study' ? (
            <div className="feedback study-feedback">
              <div className="feedback-head">
                <span className="feedback-icon"><Icon name="book" size={18} /></span>
                答案与解析
              </div>
              <div className="feedback-answer">
                <span>正确答案</span>
                <b>
                  <ReadableMathText text={answerText(q)} />
                </b>
              </div>
              <div className="feedback-explain">
                <span>解析</span>
                <p>
                  {q.explanation?.trim() ? <ReadableMathText text={q.explanation} /> : '这道题暂时没有解析'}
                </p>
              </div>
            </div>
          ) : null}

          {subjective && mode !== 'exam' && mode !== 'study' && (
            <div className="essay-practice">
              {!a?.revealed && !submitted ? (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => {
                    const cur = answersRef.current[q.id]
                    patchAnswer(q.id, { response: '', submitted: false, correct: null, revealed: true, ...(cur ? {} : {}) })
                  }}
                >
                  <Icon name="check" size={19} />
                  确定，查看答案
                </button>
              ) : (
                <>
                  <div className="ref-answer-block">
                    <span className="ref-label">{q.type === 'term' ? '标准答案（释义）' : '参考答案'}</span>
                    <p>
                      <ReadableMathText text={answerText(q)} />
                    </p>
                  </div>
                  {!submitted ? (
                    <div className="self-grade">
                      <span>和参考答案对比，你答得怎么样？</span>
                      <div>
                        <button type="button" className="btn btn-success-soft btn-sm" onClick={() => submitAnswer(q, '', true)}>
                          我答对了
                        </button>
                        <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => submitAnswer(q, '', false)}>
                          没答对
                        </button>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          )}

          {mode !== 'exam' && submitted && (
            <div ref={feedbackRef} className={`feedback ${a?.correct === true ? 'ok' : a?.correct === false ? 'bad' : 'neutral'}`}>
              <div className="feedback-head">
                <span className="feedback-icon">
                  <Icon name={a?.correct === true ? 'check' : a?.correct === false ? 'close' : 'alert'} size={18} strokeWidth={2.2} />
                </span>
                {a?.correct === true
                  ? subjective ? '你选了：答对' : '回答正确'
                  : a?.correct === false
                    ? subjective ? '你选了：没答对' : '回答错误'
                    : '这道题没有答案记录'}
              </div>
              {!subjective && q.type !== 'fill' ? (
                <div className="feedback-answer">
                  <span>正确答案</span>
                  <b>
                    <ReadableMathText text={answerText(q)} />
                  </b>
                </div>
              ) : null}
              {q.type === 'fill' ? (
                <div className="feedback-answer">
                  <span>参考答案</span>
                  <b>
                    <ReadableMathText text={answerText(q)} />
                  </b>
                </div>
              ) : null}
              <div className="feedback-explain">
                <span>解析</span>
                <p>
                  {q.explanation?.trim() ? <ReadableMathText text={q.explanation} /> : '这道题暂时没有解析'}
                </p>
              </div>
            </div>
          )}

          {mode !== 'exam' && !submitted && (q.type === 'single' || q.type === 'judge') && q.answer.length === 0 ? (
            <p className="center-hint subtle">这道题没有答案记录，作答后不会计入正确率</p>
          ) : null}
        </div>
        </div>
      </div>

      <div className="quiz-bottom">
        <div className="quiz-bottom-inner">
          <button type="button" className="btn btn-secondary quiz-prev" disabled={idx === 0} onClick={() => goTo(idx - 1)}>
            <Icon name="chevronLeft" size={19} />
            上一题
          </button>
          {primary}
        </div>
      </div>

      {cardOpen ? (
        <div className="answer-sheet-backdrop" onClick={() => setCardOpen(false)}>
          <aside className="answer-sheet" role="dialog" aria-modal="true" aria-label="答题卡" onClick={(e) => e.stopPropagation()}>
            <div className="as-head">
              <div>
                <strong>答题卡</strong>
                <span>{modeLabel} · {idx + 1}/{queue.length}</span>
              </div>
              <button type="button" className="icon-btn" aria-label="关闭答题卡" onClick={() => setCardOpen(false)}>
                <Icon name="close" size={20} />
              </button>
            </div>
            <div className="as-summary">
              <div>
                <b>{answeredCount}</b>
                <span>已作答</span>
              </div>
              <div>
                <b>
                  {mode === 'exam'
                    ? formatClock(timeLeft)
                    : live.acc === null
                      ? '—'
                      : `${live.acc}%`}
                </b>
                <span>{mode === 'exam' ? '剩余时间' : '本轮正确率'}</span>
              </div>
              <div>
                <b>{queue.length - answeredCount}</b>
                <span>未作答</span>
              </div>
            </div>
            <div className="as-grid" ref={answerGridRef}>
              {queue.map((item, i) => {
                const st = answers[item.id]
                let state = 'todo'
                if (mode === 'exam') {
                  state = hasResponseFor(item, st) ? 'done' : 'todo'
                } else if (mode !== 'study') {
                  if (st?.submitted) {
                    state = st.correct === true ? 'right' : st.correct === false ? 'wrong' : 'neutral'
                  } else if (hasResponseFor(item, st)) {
                    state = 'doing'
                  }
                }
                return (
                  <button
                    type="button"
                    key={item.id}
                    data-idx={i}
                    className={`as-cell ${state} ${i === idx ? 'current' : ''}`}
                    aria-label={`第 ${i + 1} 题`}
                    onClick={() => {
                      goTo(i)
                      setCardOpen(false)
                    }}
                  >
                    {i + 1}
                  </button>
                )
              })}
            </div>
            <div className="as-legend">
              {mode === 'exam' ? (
                <>
                  <span><i className="lg done" />已作答</span>
                  <span><i className="lg todo" />未作答</span>
                  <span><i className="lg current" />当前题</span>
                </>
              ) : mode === 'study' ? (
                <>
                  <span><i className="lg current" />当前题</span>
                  <span>点题号可直接跳转</span>
                </>
              ) : (
                <>
                  <span><i className="lg right" />答对</span>
                  <span><i className="lg wrong" />答错</span>
                  <span><i className="lg todo" />未作答</span>
                  <span><i className="lg current" />当前</span>
                </>
              )}
            </div>
          </aside>
        </div>
      ) : null}

      {exitOpen ? (
        <div className="modal-backdrop" onClick={() => !exiting && setExitOpen(false)}>
          <div className="alert exit-sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="alert-body">
              <h3>{mode === 'exam' ? '退出模拟考试？' : mode === 'study' ? '退出背题模式？' : '退出这轮练习？'}</h3>
              <p>
                {mode === 'exam'
                  ? '交卷前退出不会生成成绩，答题卡上的作答也不会计入正确率。'
                  : '答过的题会记进正确率和错题本；这里只是问你，要不要记住这次做到第几题，下次接着做。'}
              </p>
            </div>
            <div className="exit-sheet-actions">
              {mode !== 'exam' ? (
                <button type="button" className="exit-sheet-btn primary" disabled={exiting} onClick={() => exitPractice(true)}>
                  保留做题进度，下次接着做
                </button>
              ) : null}
              <button
                type="button"
                className={`exit-sheet-btn ${mode === 'exam' ? 'primary' : 'danger'}`}
                disabled={exiting}
                onClick={() => exitPractice(false)}
              >
                {exiting ? '处理中…' : mode === 'exam' ? '退出考试' : '不保留进度，直接退出'}
              </button>
              <button type="button" className="exit-sheet-btn cancel" disabled={exiting} onClick={() => setExitOpen(false)}>
                继续做题
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={submitOpen}
        title="还有题目没作答"
        message={`还有 ${queue.length - answeredCount} 道题没有作答，未作答的题会按答错计分。确定现在交卷吗？`}
        confirmText="确定交卷"
        cancelText="回去检查"
        onCancel={() => setSubmitOpen(false)}
        onConfirm={finish}
      />
    </div>
  )
}

function buildQueue(
  mode: PracticeMode,
  qs: Question[],
  stats: Map<number, QuestionStat>,
  typeFilter: QuestionType | null,
  savedOrder?: number[] | null,
): Question[] {
  const list = typeFilter ? qs.filter((q) => q.type === typeFilter) : qs
  if (mode === 'random') {
    if (Array.isArray(savedOrder) && savedOrder.length) {
      const byId = new Map(list.map((q) => [q.id, q]))
      const ordered: Question[] = []
      const used = new Set<number>()
      for (const rawId of savedOrder) {
        const q = byId.get(Number(rawId))
        if (q && !used.has(q.id)) {
          ordered.push(q)
          used.add(q.id)
        }
      }
      // Newly appended questions go at the end, shuffled once.
      return [...ordered, ...shuffle(list.filter((q) => !used.has(q.id)))]
    }
    return shuffle(list)
  }
  if (mode === 'exam') return shuffle(list).slice(0, Math.min(list.length, 20))
  if (mode === 'wrong') return list.filter((q) => stats.get(q.id)?.last_result === false)
  if (mode === 'star') return list.filter((q) => stats.get(q.id)?.starred)
  return [...list].sort((a, b) => a.order_index - b.order_index)
}
