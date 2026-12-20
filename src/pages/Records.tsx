import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PracticeSession } from '../types'
import type { PageProps } from '../pageTypes'
import { dbMessage, listSessions } from '../lib/db'
import { formatDateTime, MODE_LABEL, percent, scoreTone } from '../lib/utils'
import { IconBadge, Skeleton } from '../components/ui'
import { Icon } from '../components/Icons'

const FILTERS: Array<{ key: string; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'order', label: '顺序' },
  { key: 'random', label: '随机' },
  { key: 'wrong', label: '错题' },
  { key: 'star', label: '收藏' },
  { key: 'study', label: '背题' },
  { key: 'exam', label: '考试' },
]

export default function Records({ navigate, toast }: PageProps) {
  const [sessions, setSessions] = useState<PracticeSession[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setSessions(await listSessions(400))
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const list = useMemo(
    () => (filter === 'all' ? sessions : sessions.filter((s) => s.mode === filter)),
    [sessions, filter],
  )
  const totalAnswered = sessions.reduce((a, s) => a + s.total, 0)
  const totalCorrect = sessions.reduce((a, s) => a + s.correct, 0)
  const accuracy = percent(totalCorrect, totalAnswered)

  return (
    <div className="page records-page">
      <div className="container narrow page-enter">
        <button type="button" className="back-btn" onClick={() => navigate('/profile')}>
          <Icon name="chevronLeft" size={20} />
          我的
        </button>
        <div className="title-row">
          <div>
            <h1 className="large-title">练习记录</h1>
            <p className="large-sub">一共 {sessions.length} 次练习</p>
          </div>
        </div>

        <div className="record-summary">
          <div><b>{sessions.length}</b><span>练习次数</span></div>
          <div><b>{totalAnswered}</b><span>累计答题</span></div>
          <div><b>{totalAnswered ? `${accuracy}%` : '—'}</b><span>正确率</span></div>
        </div>

        <div className="type-filter-row record-filters" role="tablist" aria-label="筛选记录">
          {FILTERS.map((f) => (
            <button
              type="button"
              role="tab"
              key={f.key}
              aria-selected={filter === f.key}
              className={`type-filter-chip ${filter === f.key ? 'active' : ''}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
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
        ) : list.length === 0 ? (
          <p className="center-hint comment-empty">这里还没有记录</p>
        ) : (
          <div className="list-card">
            {list.map((s) => {
              const acc = percent(s.correct, s.total)
              return (
                <button
                  type="button"
                  className="list-row list-row-btn"
                  key={s.id}
                  onClick={() => (s.bank_id ? navigate(`/bank/${s.bank_id}`) : undefined)}
                >
                  <IconBadge
                    name={s.mode === 'exam' ? 'exam' : s.mode === 'wrong' ? 'repeat' : 'bolt'}
                    size={38}
                    color={s.mode === 'exam' ? 'var(--purple)' : s.mode === 'wrong' ? 'var(--orange)' : 'var(--blue)'}
                  />
                  <span className="list-row-main">
                    <span className="list-row-title">{s.bank_title || '题库'}</span>
                    <span className="list-row-sub">
                      {MODE_LABEL[s.mode] || '练习'} · {s.correct}/{s.total} 题 · {formatDateTime(s.created_at)}
                    </span>
                  </span>
                  <span className={`score-pill ${scoreTone(acc)}`}>{acc}%</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
