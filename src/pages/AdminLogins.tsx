import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AdminAnswerRow, LoginEventRow } from '../types'
import type { PageProps } from '../pageTypes'
import { dbMessage, listAdmins, listAdminTodayAnswerCounts, listAdminTodayAnswers, listTodayLogins, type AdminAnswerCount } from '../lib/db'
import { formatDateTime } from '../lib/utils'
import { IconBadge, Skeleton } from '../components/ui'
import { Icon } from '../components/Icons'

export default function AdminLogins({ session, navigate, toast }: PageProps) {
  const [logins, setLogins] = useState<LoginEventRow[]>([])
  const [counts, setCounts] = useState<AdminAnswerCount[]>([])
  const [loading, setLoading] = useState(true)
  const [allowed, setAllowed] = useState(false)
  const [expanded, setExpanded] = useState('')
  const [answers, setAnswers] = useState<AdminAnswerRow[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [admins, loginRows, answerRows] = await Promise.all([
        listAdmins().catch(() => [] as Awaited<ReturnType<typeof listAdmins>>),
        listTodayLogins(),
        listAdminTodayAnswerCounts(),
      ])
      const isAdmin = admins.some((a) => a.owner_id === session.user.id)
      setAllowed(isAdmin)
      if (isAdmin) {
        setLogins(loginRows)
        setCounts(answerRows)
      }
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setLoading(false)
    }
  }, [session.user.id, toast])

  useEffect(() => {
    load()
  }, [load])

  // Admin panel must stay live: refresh whenever this page regains focus.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      void load()
      if (expanded) {
        void listAdminTodayAnswers(expanded)
          .then((rows) => setAnswers(rows.slice(0, 10)))
          .catch(() => setAnswers([]))
      }
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load, expanded])

  const today = new Date().toDateString()
  const rows = useMemo(() => {
    const map = new Map<string, { name: string; loginCount: number; answered: number; last: string }>()
    // Answer counts come from a SECURITY DEFINER function so the admin can see
    // every account (RLS otherwise limits answer_events to the current user).
    for (const a of counts) {
      map.set(a.owner_id, { name: a.name?.trim() || '同学', loginCount: 0, answered: a.count, last: '' })
    }
    for (const e of logins) {
      if (new Date(e.created_at).toDateString() !== today) continue
      const cur = map.get(e.owner_id) || { name: e.author_name?.trim() || '同学', loginCount: 0, answered: 0, last: '' }
      cur.loginCount += 1
      if (!cur.last || e.created_at > cur.last) cur.last = e.created_at
      map.set(e.owner_id, cur)
    }
    return Array.from(map.entries())
      .map(([id, v]) => ({ id, ...v }))
      .sort((a, b) => {
        if (!a.last && !b.last) return 0
        if (!a.last) return 1
        if (!b.last) return -1
        return b.last.localeCompare(a.last)
      })
  }, [logins, counts, today])

  return (
    <div className="page admin-logins-page">
      <div className="container narrow page-enter">
        <button type="button" className="back-btn" onClick={() => navigate('/profile')}>
          <Icon name="chevronLeft" size={20} />
          我的
        </button>
        <div className="title-row">
          <div>
            <h1 className="large-title">今日登录</h1>
            <p className="large-sub">谁登录过、登录了几次、今天做了多少题</p>
          </div>
        </div>

        {loading ? (
          <div className="list-card">
            {[0, 1, 2].map((i) => (
              <div className="list-row" key={i}>
                <Skeleton height={38} width={38} radius={12} />
                <div className="list-row-main">
                  <Skeleton height={16} width={120} />
                  <Skeleton height={13} width={90} />
                </div>
              </div>
            ))}
          </div>
        ) : !allowed ? (
          <div className="card subtle-empty">
            <p>只有管理员能看这一页</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/profile')}>返回</button>
          </div>
        ) : rows.length === 0 ? (
          <p className="center-hint comment-empty">今天还没有登录或答题记录</p>
        ) : (
          <div className="list-card">
            {rows.map((u) => (
              <div key={u.id}>
                <button
                  type="button"
                  className="list-row list-row-btn admin-login-row"
                  onClick={async () => {
                    if (expanded === u.id) {
                      setExpanded('')
                      setAnswers([])
                      return
                    }
                    setExpanded(u.id)
                    setAnswers([])
                    try {
                      const rows = await listAdminTodayAnswers(u.id)
                      setAnswers(rows.slice(0, 10))
                    } catch {
                      setAnswers([])
                    }
                  }}
                >
                  <IconBadge name="user" size={38} color="var(--blue)" />
                  <span className="list-row-main">
                    <span className="list-row-title">{u.name}</span>
                    <span className="list-row-sub">{u.last ? `最近登录 ${formatDateTime(u.last)}` : '今天没有登录记录'}</span>
                  </span>
                  <span className="admin-login-stats">
                    <b>登录 {u.loginCount} 次</b>
                    <b>做题 {u.answered} 题</b>
                  </span>
                  <Icon name={expanded === u.id ? 'chevronDown' : 'chevronRight'} size={17} color="var(--text-3)" />
                </button>
                {expanded === u.id ? (
                  <div className="admin-answer-list">
                    {answers.length === 0 ? (
                      <p className="hint">今天还没有答题记录</p>
                    ) : (
                      answers.map((a, i) => (
                        <div className="admin-answer-row" key={`${a.question_id}-${i}`}>
                          <span className={a.correct ? 'ans-ok' : 'ans-no'}>{a.correct ? '对' : a.correct === false ? '错' : '看'}</span>
                          <span>{a.stem || `第 ${a.question_id ?? '?'} 题`}</span>
                          <time>{formatDateTime(a.created_at)}</time>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
