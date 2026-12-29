import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AdminRow, AnswerEventRow, Bank, LoginEventRow, PracticeSession, QuestionStat } from '../types'
import type { PageProps } from '../pageTypes'
import type { AppProfile } from '../lib/profile'
import { cloud } from '../cloud'
import {
  claimAdmin,
  dbMessage,
  listAdmins,
  listAdminTodayAnswerCounts,
  listAllBanks,
  listAnswerEvents,
  type AdminAnswerCount,
  listFavoriteBankIds,
  listTodayLogins,
  listMyBanks,
  listSessions,
  listStats,
} from '../lib/db'
import {
  clearMyAi,
  loadMyAi,
  normalizeBaseUrl,
  saveMyAi,
  validateMyAi,
  type PersonalAi,
} from '../lib/myAi'
import { displayName, formatDateTime, MODE_LABEL, percent, publicName, scoreTone, studyStreak, userSubtitle } from '../lib/utils'
import { getCachedAvatar } from '../lib/profile'
import { ConfirmDialog, IconBadge, Skeleton } from '../components/ui'
import { Icon } from '../components/Icons'

export type ThemePref = 'system' | 'light' | 'dark' | 'eye'

const THEME_HINTS: Record<ThemePref, string> = {
  system: '跟随设备外观，自动切换浅色或深色。',
  light: '明亮清爽的默认界面。',
  dark: '夜间低亮度，减少屏幕刺眼。',
  eye: '暖纸底色与柔和对比，降低蓝光刺激，适合长时间刷题。',
}

interface ProfileProps extends PageProps {
  theme: ThemePref
  onThemeChange: (t: ThemePref) => void
  onProfileSaved?: (p: AppProfile) => void
}

const EMPTY_AI: PersonalAi = { baseUrl: '', apiKey: '', model: '' }

export default function Profile({ session, navigate, toast, theme, onThemeChange, onProfileSaved }: ProfileProps) {
  const [loading, setLoading] = useState(true)
  const [sessions, setSessions] = useState<PracticeSession[]>([])
  const [events, setEvents] = useState<AnswerEventRow[]>([])
  const [qstats, setQstats] = useState<QuestionStat[]>([])
  const [favCount, setFavCount] = useState(0)
  const [loginEvents, setLoginEvents] = useState<LoginEventRow[]>([])
  const [adminCounts, setAdminCounts] = useState<AdminAnswerCount[]>([])
  const [trend, setTrend] = useState<{ width: number; height: number; points: Array<{ x: number; y: number }> } | null>(null)
  const barsRef = useRef<HTMLDivElement | null>(null)
  const trackRefs = useRef<Array<HTMLDivElement | null>>([])
  const [banks, setBanks] = useState<Bank[]>([])
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const [admins, setAdmins] = useState<AdminRow[]>([])
  const [adminCode, setAdminCode] = useState('')
  const [claiming, setClaiming] = useState(false)
  const [claimError, setClaimError] = useState('')
  const [aiSaved, setAiSaved] = useState<PersonalAi | null>(() => loadMyAi())
  const [aiEditing, setAiEditing] = useState<boolean>(() => !loadMyAi())
  const [aiCfg, setAiCfg] = useState<PersonalAi>(() => loadMyAi() ?? EMPTY_AI)
  const [aiError, setAiError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [s, b, adminRows, st, ev, favIds, allBanks, logins, answerCounts] = await Promise.all([
        listSessions(120),
        listMyBanks(session.user.id),
        listAdmins().catch(() => [] as AdminRow[]),
        listStats(),
        listAnswerEvents(),
        listFavoriteBankIds().catch(() => [] as number[]),
        listAllBanks().catch(() => [] as Bank[]),
        listTodayLogins().catch(() => [] as LoginEventRow[]),
        listAdminTodayAnswerCounts().catch(() => [] as AdminAnswerCount[]),
      ])
      let mine = b
      if (!mine.length && allBanks.length) {
        // After an account change the session id may differ from the bank owner id.
        const myName = displayName(session.user).replace(/[^a-z0-9\u4e00-\u9fa5]/gi, '')
        mine = allBanks.filter((bank) => {
          const owner = (bank.owner_name || bank.author_name || '').replace(/[^a-z0-9\u4e00-\u9fa5]/gi, '')
          return bank.owner_id === session.user.id || (!!myName && owner === myName)
        })
      }
      setSessions(s)
      setBanks(mine)
      setAdmins(adminRows)
      setQstats(st)
      setEvents(ev)
      setFavCount(favIds.length)
      setLoginEvents(logins)
      setAdminCounts(answerCounts)
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setLoading(false)
    }
  }, [session.user.id, toast])

  useEffect(() => {
    load()
  }, [load])

  // Refresh as soon as the user comes back to this tab after practicing.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  const isAdmin = admins.some((a) => a.owner_id === session.user.id)
  const anyAdmin = admins.length > 0

  const totalAnswered = qstats.reduce((a, s) => a + s.correct_count + s.wrong_count, 0)
  const totalCorrect = qstats.reduce((a, s) => a + s.correct_count, 0)
  const accuracy = percent(totalCorrect, totalAnswered)
  const doneQuestions = qstats.filter((s) => s.correct_count + s.wrong_count > 0).length
  const streak = studyStreak(events.map((e) => ({ created_at: e.created_at })))
  const sharedCount = banks.filter((b) => b.is_public).length

  const studyDays = useMemo(() => {
    const set = new Set<string>()
    for (const e of events) {
      const d = new Date(e.created_at)
      set.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`)
    }
    return set.size
  }, [events])

  const todayLogins = useMemo(() => {
    const map = new Map<string, { name: string; count: number; answered: number; last: string }>()
    const today = new Date().toDateString()
    for (const a of adminCounts) {
      map.set(a.owner_id, { name: a.name?.trim() || '同学', count: 0, answered: a.count, last: '' })
    }
    for (const e of loginEvents) {
      if (new Date(e.created_at).toDateString() !== today) continue
      const cur = map.get(e.owner_id) || { name: e.author_name?.trim() || '同学', count: 0, answered: 0, last: '' }
      cur.count += 1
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
  }, [loginEvents, adminCounts])

  const week = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const list = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today)
      d.setDate(d.getDate() - (6 - i))
      const start = d.getTime()
      const end = start + 24 * 60 * 60 * 1000
      const count = events.filter((e) => {
        const t = new Date(e.created_at).getTime()
        return t >= start && t < end
      }).length
      return {
        label: i === 6 ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`,
        count,
      }
    })
    const max = Math.max(1, ...list.map((x) => x.count))
    return { list, max }
  }, [events])

  useEffect(() => {
    const bars = barsRef.current
    if (!bars) return
    const measure = () => {
      const box = bars.getBoundingClientRect()
      if (!box.width || !box.height) return
      const points = week.list.map((d, i) => {
        const track = trackRefs.current[i]?.getBoundingClientRect()
        const pct = d.count > 0 ? Math.max(10, Math.round((d.count / week.max) * 100)) : 3.5
        return {
          x: track ? track.left - box.left + track.width / 2 : ((i + 0.5) / 7) * box.width,
          y: track ? track.top - box.top + track.height * (1 - pct / 100) : box.height / 2,
        }
      })
      setTrend({ width: box.width, height: box.height, points })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(bars)
    return () => observer.disconnect()
  }, [week])

  async function doLogout() {
    setLoggingOut(true)
    try {
      const res = await cloud.auth.signOut()
      if (res?.error) {
        toast(res.error.message || '退出失败，请稍后再试', 'error')
        return
      }
      // App switches to the login view through the auth state listener
    } catch (e: any) {
      toast(e?.message || '退出失败，请稍后再试', 'error')
    } finally {
      setLoggingOut(false)
      setLogoutOpen(false)
    }
  }

  async function doClaim() {
    const code = adminCode.trim()
    if (!code) {
      setClaimError('请输入管理员口令')
      return
    }
    setClaiming(true)
    setClaimError('')
    try {
      const res = await claimAdmin(code, publicName(session.user))
      if (res?.ok) {
        toast(res.already ? '你已经是管理员了' : '管理员绑定成功', 'success')
        setAdminCode('')
        const rows = await listAdmins().catch(() => [] as AdminRow[])
        setAdmins(rows)
      } else if (res?.reason === 'already_claimed') {
        setClaimError('管理员已经被其他账号绑定了，如果绑错了账号，请联系帮你搭建应用的人')
      } else if (res?.reason === 'bad_code') {
        setClaimError('管理员口令不正确，请检查后再试')
      } else {
        setClaimError('绑定失败，请稍后再试')
      }
    } catch (e: any) {
      setClaimError(dbMessage(e))
    } finally {
      setClaiming(false)
    }
  }

  function saveAiConfig() {
    const problem = validateMyAi(aiCfg)
    if (problem) {
      setAiError(problem)
      return
    }
    try {
      const saved = saveMyAi(aiCfg)
      setAiSaved(saved)
      setAiCfg(saved)
      setAiEditing(false)
      setAiError('')
      toast('AI 配置已保存在这台设备上', 'success')
    } catch {
      setAiError('保存失败：浏览器可能禁用了本地存储')
    }
  }

  function removeAiConfig() {
    clearMyAi()
    setAiSaved(null)
    setAiCfg(EMPTY_AI)
    setAiEditing(true)
    setAiError('')
    toast('已清除本机的 AI 配置', 'info')
  }

  const name = displayName(session.user)
  const recent = sessions.slice(0, 2)
  let aiHost = ''
  try {
    aiHost = aiSaved ? new URL(normalizeBaseUrl(aiSaved.baseUrl)).host : ''
  } catch {
    aiHost = ''
  }

  return (
    <div className="page">
      <div className="container narrow page-enter">
        <div className="title-row">
          <div>
            <h1 className="large-title">我的</h1>
            <p className="large-sub">看看自己一路刷了多少题</p>
          </div>
        </div>

        <section className="card profile-card profile-hero-card">
          <button
            type="button"
            className="profile-avatar-wrap"
            aria-label="修改头像"
            onClick={() => navigate('/profile/avatar')}
          >
            <span className="profile-avatar">
              {getCachedAvatar() ? <img src={getCachedAvatar() as string} alt="" className="avatar-img" /> : name.slice(0, 1)}
            </span>
            <span className="avatar-edit-dot"><Icon name="edit" size={12} /></span>
          </button>
          <button
            type="button"
            className="profile-main profile-name-btn"
            aria-label="修改昵称"
            onClick={() => navigate('/profile/nickname')}
          >
            <h2>{name}</h2>
            <p>{userSubtitle(session.user)}</p>
          </button>
          {isAdmin ? <span className="admin-pill">管理员</span> : <span className="profile-pill">已登录</span>}
          <button
            type="button"
            className="profile-hero-more"
            aria-label="修改个人资料"
            onClick={() => setProfileMenuOpen(true)}
          >
            <Icon name="chevronRight" size={18} color="var(--text-3)" />
          </button>
        </section>

        <section className="card profile-summary">
          <div className="summary-grid">
            <div className="summary-cell">
              <IconBadge name="bolt" size={38} color="var(--blue)" />
              <div>
                <b>{loading ? '—' : totalAnswered}</b>
                <span>累计刷题</span>
              </div>
            </div>
            <div className="summary-cell">
              <IconBadge name="target" size={38} color="var(--green)" />
              <div>
                <b>{loading ? '—' : totalAnswered ? `${accuracy}%` : '—'}</b>
                <span>综合正确率</span>
              </div>
            </div>
            <div className="summary-cell">
              <IconBadge name="flame" size={38} color="var(--orange)" />
              <div>
                <b>{loading ? '—' : studyDays}</b>
                <span>学习天数</span>
              </div>
            </div>
            <div className="summary-cell">
              <IconBadge name="trophy" size={38} color="var(--red)" />
              <div>
                <b>{loading ? '—' : streak}</b>
                <span>连续学习</span>
              </div>
            </div>
          </div>
          <div className="summary-divider" />
          <button type="button" className="summary-row" onClick={() => navigate('/banks/mine')}>
            <IconBadge name="library" size={30} color="var(--indigo)" />
            <span className="summary-row-label">我的题库</span>
            <b>{loading ? '—' : banks.length}</b>
            <Icon name="chevronRight" size={16} color="var(--text-3)" />
          </button>
          <button type="button" className="summary-row" onClick={() => navigate('/banks/shared')}>
            <IconBadge name="users" size={30} color="var(--teal)" />
            <span className="summary-row-label">共享题库</span>
            <b>{loading ? '—' : sharedCount}</b>
            <Icon name="chevronRight" size={16} color="var(--text-3)" />
          </button>
          <button type="button" className="summary-row" onClick={() => navigate('/banks/favorite')}>
            <IconBadge name="star" size={30} color="var(--yellow)" />
            <span className="summary-row-label">收藏题库</span>
            <b>{loading ? '—' : favCount}</b>
            <Icon name="chevronRight" size={16} color="var(--text-3)" />
          </button>
        </section>

        {isAdmin ? (
          <section className="card admin-card login-card">
            <div className="admin-head">
              <IconBadge name="users" size={44} color="var(--blue)" />
              <div>
                <h2>今天有谁登录</h2>
                <p>登录次数和做题数量</p>
              </div>
              <button type="button" className="profile-hero-more" aria-label="查看全部" onClick={() => navigate('/admin/logins')}>
                <Icon name="chevronRight" size={18} color="var(--text-3)" />
              </button>
            </div>
            {todayLogins.length === 0 ? (
              <p className="center-hint comment-empty">今天还没有登录或答题记录</p>
            ) : (
              <div className="login-preview-list">
                {todayLogins.slice(0, 3).map((u) => (
                  <button type="button" className="login-preview-row" key={u.id} onClick={() => navigate('/admin/logins')}>
                    <span className="login-preview-main">
                      <b className="login-preview-name">{u.name}</b>
                      <span className="login-preview-meta">登录 {u.count} 次 · 做题 {u.answered} 题</span>
                    </span>
                    <span className="login-preview-time">{u.last ? formatDateTime(u.last) : '无登录'}</span>
                  </button>
                ))}
                <button type="button" className="btn btn-secondary btn-block btn-sm" onClick={() => navigate('/admin/logins')}>
                  查看全部
                </button>
              </div>
            )}
          </section>
        ) : null}

        {isAdmin ? (
          <section className="card admin-card">
            <div className="admin-head">
              <IconBadge name="users" size={44} color="var(--purple)" />
              <div>
                <h2>管理员模式已开启</h2>
                <p>你可以使用应用内置 AI 上传题库并共享给所有人，也可以管理共享题库里的留言。</p>
              </div>
            </div>
            <div className="admin-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/upload')}>
                <Icon name="upload" size={17} />
                上传共享题库
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/banks')}>
                管理题库
              </button>
            </div>
          </section>
        ) : null}

        <section className="card ai-card" id="ai-config">
          <div className="card-head">
            <div>
              <h2>我的 AI 配置</h2>
              <p className="card-sub">
                上传文档拆题时使用。普通同学用你自己的 AI 解析，不占用别人的额度；API Key 只保存在这台设备的浏览器里，不会上传到服务器。
              </p>
            </div>
          </div>

          {aiSaved && !aiEditing ? (
            <div className="ai-summary">
              <div className="ai-summary-main">
                <span className="ai-dot" />
                <div>
                  <strong>{aiSaved.model}</strong>
                  <span>{aiHost || aiSaved.baseUrl}</span>
                </div>
              </div>
              <div className="ai-summary-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setAiCfg(aiSaved)
                    setAiEditing(true)
                    setAiError('')
                  }}
                >
                  修改
                </button>
                <button type="button" className="btn btn-danger-soft btn-sm" onClick={removeAiConfig}>
                  清除
                </button>
              </div>
            </div>
          ) : (
            <div className="ai-form">
              <label className="field">
                <span className="field-label">接口地址（Base URL）</span>
                <div className="field-box">
                  <input
                    type="url"
                    placeholder="例如 https://api.deepseek.com/v1"
                    value={aiCfg.baseUrl}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    onChange={(e) => {
                      setAiCfg((c) => ({ ...c, baseUrl: e.target.value }))
                      setAiError('')
                    }}
                  />
                </div>
              </label>
              <label className="field">
                <span className="field-label">API Key</span>
                <div className="field-box">
                  <input
                    type="password"
                    placeholder="sk-…"
                    value={aiCfg.apiKey}
                    autoComplete="off"
                    onChange={(e) => {
                      setAiCfg((c) => ({ ...c, apiKey: e.target.value }))
                      setAiError('')
                    }}
                  />
                </div>
              </label>
              <label className="field">
                <span className="field-label">模型名称</span>
                <div className="field-box">
                  <input
                    type="text"
                    placeholder="例如 deepseek-chat"
                    value={aiCfg.model}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    onChange={(e) => {
                      setAiCfg((c) => ({ ...c, model: e.target.value }))
                      setAiError('')
                    }}
                  />
                </div>
              </label>
              {aiError ? (
                <div className="form-error" role="alert">
                  <Icon name="alert" size={18} />
                  <span>{aiError}</span>
                </div>
              ) : null}
              <div className="ai-form-actions">
                {aiSaved ? (
                  <button type="button" className="btn btn-secondary" onClick={() => { setAiCfg(aiSaved); setAiEditing(false); setAiError('') }}>
                    取消
                  </button>
                ) : null}
                <button type="button" className="btn btn-primary" onClick={saveAiConfig}>
                  保存配置
                </button>
              </div>
              <p className="ai-tips">
                支持 OpenAI 格式的接口，比如 DeepSeek（接口地址 https://api.deepseek.com/v1，模型 deepseek-chat）、通义千问、Kimi、智谱等。接口要允许浏览器跨域访问，按各平台说明填就行。
                {isAdmin ? ' 你是管理员：不配置时默认使用应用内置 AI。' : ''}
              </p>
            </div>
          )}
        </section>

        <section className="card chart-card">
          <div className="card-head">
            <div>
              <h2>最近 7 天</h2>
              <p className="card-sub">每天完成的题目数量</p>
            </div>
            <span className="chart-total">{week.list.reduce((a, x) => a + x.count, 0)} 题</span>
          </div>
          <div className="chart-wrap">
          <div className="bars" ref={barsRef}>
            {week.list.map((d) => (
              <div className="bar-col" key={d.label}>
                <span className="bar-count">{d.count > 0 ? d.count : ''}</span>
                <div className="bar-track" ref={(el) => { trackRefs.current[week.list.indexOf(d)] = el }}>
                  <span
                    className={`bar-fill ${d.label === '今天' ? 'today' : ''}`}
                    style={{ height: d.count > 0 ? `${Math.max(10, Math.round((d.count / week.max) * 100))}%` : '4px' }}
                  />
                </div>
                <span className="bar-label">{d.label}</span>
              </div>
            ))}
          </div>
          {trend && week.list.some((d) => d.count > 0) ? (
            <svg className="week-trend" width={trend.width} height={trend.height} viewBox={`0 0 ${trend.width} ${trend.height}`} aria-hidden="true">
              <polyline
                points={trend.points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                fill="none"
                stroke="var(--orange)"
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {trend.points.map((p, i) => (
                <circle key={week.list[i].label} cx={p.x} cy={p.y} r="3.4" fill="var(--bg-elev)" stroke="var(--orange)" strokeWidth="2" />
              ))}
            </svg>
          ) : null}
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <h2>练习记录</h2>
            <span className="section-note">最近 {recent.length} 次</span>
          </div>
          {loading ? (
            <div className="list-card">
              {[0, 1, 2].map((i) => (
                <div className="list-row" key={i}>
                  <Skeleton height={38} width={38} radius={12} />
                  <div className="list-row-main">
                    <Skeleton height={16} width="55%" />
                    <Skeleton height={13} width="40%" />
                  </div>
                </div>
              ))}
            </div>
          ) : recent.length === 0 ? (
            <div className="card subtle-empty">
              <p>还没有练习记录，完成一轮刷题或模拟考后就会出现在这里</p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/banks')}>
                去刷题
              </button>
            </div>
          ) : (
            <>
            <div className="list-card">
              {recent.map((s) => {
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
            <button type="button" className="btn btn-secondary btn-block btn-sm" onClick={() => navigate('/records')}>
              查看全部记录
            </button>
            </>
          )}
        </section>

        <section className="section">
          <div className="section-head">
            <h2>外观</h2>
          </div>
          <div className="card pref-card">
            <div className="segmented">
              {(
                [
                  ['system', '跟随系统'],
                  ['light', '浅色'],
                  ['dark', '深色'],
                  ['eye', '护眼'],
                ] as Array<[ThemePref, string]>
              ).map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  className={`segmented-item ${theme === value ? 'active' : ''}`}
                  aria-pressed={theme === value}
                  onClick={() => onThemeChange(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="pref-hint">{THEME_HINTS[theme]}</p>
          </div>
        </section>

        <button type="button" className="btn btn-danger-soft btn-block logout-btn" onClick={() => setLogoutOpen(true)}>
          <Icon name="logout" size={19} />
          退出登录
        </button>
        <p className="center-hint subtle">数据保存在云端，换设备登录同一个账号也能接着刷</p>
      </div>

      {profileMenuOpen ? (
        <div className="modal-backdrop" onClick={() => setProfileMenuOpen(false)}>
          <div className="alert profile-action-sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="alert-body">
              <h3>修改个人资料</h3>
              <p>想改哪一样？</p>
            </div>
            <div className="exit-sheet-actions">
              <button type="button" className="exit-sheet-btn primary" onClick={() => navigate('/profile/avatar')}>
                修改头像
              </button>
              <button type="button" className="exit-sheet-btn" onClick={() => navigate('/profile/nickname')}>
                修改昵称
              </button>
              <button type="button" className="exit-sheet-btn cancel" onClick={() => setProfileMenuOpen(false)}>
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={logoutOpen}
        title="退出登录？"
        message="退出后需要用微信或邮箱密码重新登录，学习数据不会丢失。"
        confirmText="退出登录"
        danger
        busy={loggingOut}
        onCancel={() => setLogoutOpen(false)}
        onConfirm={doLogout}
      />
    </div>
  )
}
