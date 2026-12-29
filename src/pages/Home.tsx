import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AnswerEventRow, Bank, GlobalCommentRow, PracticeSession, QuestionStat, StudyPulse } from '../types'
import type { PracticeCheckpointRow } from '../lib/db'
import type { PageProps } from '../pageTypes'
import {
  addGlobalComment,
  dbMessage,
  deleteGlobalComment,
  getLatestCheckpoint,
  getStudyPulse,
  listAdmins,
  listAnswerEvents,
  listGlobalComments,
  listMyBanks,
  listPublicBanks,
  listSessions,
  listStats,
  touchPresence,
} from '../lib/db'
import {
  dailyMotivation,
  displayName,
  formatDateTime,
  greeting,
  MODE_LABEL,
  percent,
  publicName,
  scoreTone,
  startOfToday,
  studyGapText,
  studyStreak,
  summarizeStats,
} from '../lib/utils'
import { BankBadge, ConfirmDialog, Ring, Skeleton, Spinner } from '../components/ui'
import { Icon } from '../components/Icons'
import { getCachedAvatar } from '../lib/profile'
import {
  HERO_PALETTES,
  heroPaletteById,
  loadHeroState,
  resolveHeroPalette,
  rollRandomPalette,
  saveHeroPreference,
  type AppearanceMode,
  type HeroPalette,
} from '../lib/heroTheme'

interface HomeProps extends PageProps {
  appearance: AppearanceMode
  onToggleEye: () => void
}

export default function Home({ session, navigate, toast, appearance, onToggleEye }: HomeProps) {
  const eyeActive = appearance === 'eye'
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [myBanks, setMyBanks] = useState<Bank[]>([])
  const [publicBanks, setPublicBanks] = useState<Bank[]>([])
  const [stats, setStats] = useState<QuestionStat[]>([])
  const [sessions, setSessions] = useState<PracticeSession[]>([])
  const [events, setEvents] = useState<AnswerEventRow[]>([])
  const [resume, setResume] = useState<PracticeCheckpointRow | null>(null)
  const [pulse, setPulse] = useState<StudyPulse | null>(null)
  const [motivation, setMotivation] = useState(() => dailyMotivation())
  const [isAdmin, setIsAdmin] = useState(false)
  const [lounge, setLounge] = useState<GlobalCommentRow[]>([])
  const [loungeDraft, setLoungeDraft] = useState('')
  const [loungeBusy, setLoungeBusy] = useState(false)
  const [loungeLoading, setLoungeLoading] = useState(true)
  const [loungeToDelete, setLoungeToDelete] = useState<GlobalCommentRow | null>(null)
  const [deletingLounge, setDeletingLounge] = useState(false)
  const [hero, setHero] = useState(() => loadHeroState())
  const [paletteOpen, setPaletteOpen] = useState(false)
  const heroPalette = resolveHeroPalette(hero, appearance)
  const activeHero = heroPaletteById(heroPalette)

  function chooseHeroDefault() {
    saveHeroPreference('default')
    setHero((prev) => ({ ...prev, pref: 'default' }))
    setPaletteOpen(false)
  }

  function chooseHeroPalette(id: HeroPalette) {
    saveHeroPreference(id)
    setHero((prev) => ({ ...prev, pref: id }))
    setPaletteOpen(false)
  }

  function chooseHeroRandom() {
    const palette = rollRandomPalette(heroPalette)
    saveHeroPreference('random')
    setHero({ pref: 'random', random: palette })
    setPaletteOpen(false)
  }

  const load = useCallback(async () => {
    setError('')
    setLoading(true)
    try {
      const [mine, shared, st, se, ev, cp] = await Promise.all([
        listMyBanks(session.user.id),
        listPublicBanks(),
        listStats(),
        listSessions(80),
        listAnswerEvents(),
        getLatestCheckpoint().catch(() => null),
      ])
      setMyBanks(mine)
      setPublicBanks(shared)
      setStats(st)
      setSessions(se)
      setEvents(ev)
      setResume(cp)
    } catch (e: any) {
      setError(e?.message || '加载失败，请稍后重试')
    } finally {
      setLoading(false)
    }
    try {
      await touchPresence()
      setPulse(await getStudyPulse())
    } catch {
      /* presence is best-effort */
    }
  }, [session.user.id])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = dailyMotivation()
      setMotivation((prev) => (prev === next ? prev : next))
    }, 60 * 1000)
    return () => window.clearInterval(timer)
  }, [])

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

  useEffect(() => {
    let cancelled = false
    listAdmins()
      .then((rows) => {
        if (!cancelled) setIsAdmin(rows.some((a) => a.owner_id === session.user.id))
      })
      .catch(() => {
        /* best effort */
      })
    listGlobalComments(40)
      .then((rows) => {
        if (!cancelled) setLounge(rows)
      })
      .catch(() => {
        /* ignore */
      })
      .finally(() => {
        if (!cancelled) setLoungeLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [session.user.id])

  async function postLounge() {
    const content = loungeDraft.trim()
    if (!content) return
    if (content.length > 500) {
      toast('留言最多 500 字，精简一下吧', 'info')
      return
    }
    setLoungeBusy(true)
    try {
      const row = await addGlobalComment(publicName(session.user), content)
      setLounge((prev) => [row, ...prev])
      setLoungeDraft('')
      toast('已发布到公共讨论区', 'success')
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setLoungeBusy(false)
    }
  }

  async function confirmDeleteLounge() {
    if (!loungeToDelete) return
    setDeletingLounge(true)
    try {
      const n = await deleteGlobalComment(loungeToDelete.id)
      if (n > 0) {
        setLounge((prev) => prev.filter((c) => c.id !== loungeToDelete.id))
        toast('留言已删除', 'success')
      } else {
        toast('删除失败，可能没有权限', 'error')
      }
      setLoungeToDelete(null)
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setDeletingLounge(false)
    }
  }

  const leaderboard = useMemo(() => {
    const map = new Map<string, { owner_id: string; name: string; banks: number; questions: number }>()
    for (const b of publicBanks) {
      if (!b.is_public) continue
      const name = (b.author_name || b.owner_name || '同学').trim() || '同学'
      const cur = map.get(b.owner_id) || { owner_id: b.owner_id, name, banks: 0, questions: 0 }
      if (cur.name === '同学' && name !== '同学') cur.name = name
      cur.banks += 1
      cur.questions += b.question_count || 0
      map.set(b.owner_id, cur)
    }
    return Array.from(map.values()).sort((a, b) => b.banks - a.banks || b.questions - a.questions || a.name.localeCompare(b.name))
  }, [publicBanks])

  const loungeRoots = useMemo(
    () => lounge.filter((c) => c.parent_id == null).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [lounge],
  )

  useEffect(() => {
    // Presence itself is kept alive app-wide (App.tsx); here we just refresh
    // the displayed numbers every 10 seconds while Home is open.
    const timer = window.setInterval(async () => {
      try {
        setPulse(await getStudyPulse())
      } catch {
        /* ignore pulse refresh failure */
      }
    }, 10000)
    return () => window.clearInterval(timer)
  }, [])

  const todayStart = startOfToday().getTime()
  const todayEvents = events.filter((e) => new Date(e.created_at).getTime() >= todayStart)
  const todayAnswered = todayEvents.length
  const todayCorrect = todayEvents.filter((e) => e.correct === true).length
  const totalAnswered = stats.reduce((a, s) => a + s.correct_count + s.wrong_count, 0)
  const totalCorrect = stats.reduce((a, s) => a + s.correct_count, 0)
  const overallAcc = percent(totalCorrect, totalAnswered)
  const streak = studyStreak(events.map((e) => ({ created_at: e.created_at })))
  const dailyGoal = 30
  const recent = sessions.slice(0, 5)
  const sharedFromOthers = publicBanks.filter((b) => b.owner_id !== session.user.id)
  const topMine = myBanks.slice(0, 2)
  const topShared = sharedFromOthers.slice(0, 2)
  const nextBank = myBanks[0] || sharedFromOthers[0]
  const heroHeadline = !loading && myBanks.length === 0 ? '上传文档，生成题库' : motivation
  const continueTarget = resume
    ? `/practice/${resume.bank_id}?mode=${resume.mode}${resume.qtype ? `&type=${resume.qtype}` : ''}&t=${Date.now()}`
    : nextBank
      ? `/bank/${nextBank.id}`
      : '/banks'
  const now = new Date()
  const dateText = `${now.getMonth() + 1}月${now.getDate()}日 · 星期${'日一二三四五六'[now.getDay()]}`

  return (
    <div className="page">
      <div className="container">
        <div className="home-top">
          <div className="home-brand">
            <span className="logo-mark logo-mark-sm" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
                <path d="M13.4 2.6 5 13.4h5.7l-.8 8 8.4-10.8h-5.7z" fill="#fff" />
              </svg>
            </span>
            <span>刷题搭子</span>
          </div>
          <div className="home-top-actions">
            <button
              type="button"
              className={`icon-btn eye-toggle ${eyeActive ? 'active' : ''}`}
              onClick={onToggleEye}
              aria-label={eyeActive ? '关闭护眼模式' : '开启护眼模式'}
              aria-pressed={eyeActive}
              title={eyeActive ? '关闭护眼模式' : '护眼模式'}
            >
              <Icon name="eye" size={19} />
            </button>
            <button type="button" className="avatar-btn" onClick={() => navigate('/profile')} aria-label="我的">
              {displayName(session.user).slice(0, 1)}
            </button>
          </div>
        </div>

        <div className="page-enter">
          <section className="hero-card" data-hero={heroPalette}>
            <div className="hero-glow" aria-hidden="true" />
            <span className="hero-sheen" aria-hidden="true" />
            <div className="hero-top">
              <div>
                <p className="hero-eyebrow">{greeting()}，{displayName(session.user)}</p>
                <h1 className={`hero-title ${heroHeadline.length > 9 ? 'long' : ''}`}>{heroHeadline}</h1>
                <p className="hero-date">{dateText}</p>
              </div>
              <div className="hero-side">
                <button
                  type="button"
                  className="hero-pref-btn"
                  onClick={() => setPaletteOpen(true)}
                  aria-label="主页卡片配色设置"
                  title={`卡片配色 · ${
                    hero.pref === 'default'
                      ? `跟随外观（${activeHero.name}）`
                      : hero.pref === 'random'
                        ? '每次随机'
                        : activeHero.name
                  }`}
                >
                  <Icon name="settings" size={17} />
                </button>
                <Ring
                  value={Math.min(todayAnswered / dailyGoal, 1)}
                  size={96}
                  stroke={9}
                  color="#FFFFFF"
                  track="rgba(255,255,255,0.24)"
                >
                  <span className="hero-ring-num">{todayAnswered}</span>
                  <span className="hero-ring-sub">今日题量</span>
                </Ring>
              </div>
            </div>

            <div className="hero-stats">
              <div>
                <b>{todayAnswered}</b>
                <span>今日已刷</span>
              </div>
              <div>
                <b>{todayAnswered ? `${percent(todayCorrect, todayAnswered)}%` : '—'}</b>
                <span>今日正确率</span>
              </div>
              <div>
                <b>{streak}</b>
                <span>连续学习天数</span>
              </div>
            </div>

            <div className="hero-actions">
              <button type="button" className="hero-btn light" onClick={() => navigate('/upload')}>
                <Icon name="plus" size={18} strokeWidth={2.2} />
                上传新文档
              </button>
              <button
                type="button"
                className="hero-btn ghost"
                onClick={() => navigate(continueTarget)}
              >
                {resume || nextBank ? '继续刷题' : '看看题库'}
              </button>
            </div>
          </section>

          {error ? (
            <div className="inline-error">
              <Icon name="alert" size={18} />
              <span>{error}</span>
              <button type="button" onClick={load}>重试</button>
            </div>
          ) : null}

          <section className="card pulse-card">
            <div className="card-head">
              <div>
                <h2>一起在学</h2>
                <p className="card-sub">把链接分享给同学，登录后开始刷题，这里就能看到大家的学习动态</p>
              </div>
              <span className="live-pill"><i />实时</span>
            </div>
            <div className="pulse-grid">
              <div className="pulse-cell pulse-main">
                <div className="pulse-num">{pulse ? pulse.online_now : '—'}</div>
                <div className="pulse-label">位同学正在学习</div>
                <div className="pulse-hint">{studyGapText(pulse?.last_seen_minutes)}</div>
              </div>
              <div className="pulse-cell">
                <div className="pulse-num">{pulse ? pulse.active_today : '—'}</div>
                <div className="pulse-label">今日活跃</div>
              </div>
              <div className="pulse-cell">
                <div className="pulse-num">{pulse ? pulse.learners_total : '—'}</div>
                <div className="pulse-label">累计学习人数</div>
              </div>
              <div className="pulse-cell">
                <div className="pulse-num">{pulse ? pulse.answered_today : '—'}</div>
                <div className="pulse-label">今日全站刷题</div>
              </div>
            </div>
          </section>

          <section className="section">
            <div className="section-head">
              <h2>公共讨论区</h2>
              <span className="section-note">{loungeRoots.length ? `${loungeRoots.length} 个帖子` : '每个题库里还有单独的讨论区'}</span>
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
                  placeholder="学习打卡、求资料、分享方法、提建议，都可以在这里说…"
                  value={loungeDraft}
                  maxLength={500}
                  rows={2}
                  onChange={(e) => setLoungeDraft(e.target.value)}
                />
              </div>
              <div className="comment-form-foot">
                <span className="hint">{loungeDraft.length}/500</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!loungeDraft.trim() || loungeBusy}
                  onClick={postLounge}
                >
                  {loungeBusy ? '发送中…' : '发布留言'}
                </button>
              </div>
            </div>
            {loungeLoading ? (
              <div className="comment-loading">
                <Spinner size={20} color="var(--blue)" />
              </div>
            ) : loungeRoots.length === 0 ? (
              <p className="center-hint comment-empty">还没有人发帖，来打个招呼吧</p>
            ) : (
              <div className="comment-list">
                {loungeRoots.slice(0, 2).map((c) => {
                  const replyCount = lounge.filter((r) => r.parent_id === c.id).length
                  const canDel = c.owner_id === session.user.id || isAdmin
                  const author = c.author_name?.trim() || '同学'
                  return (
                    <div
                      className="card comment-item comment-item-link"
                      key={c.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate(`/discuss/${c.id}`)}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/discuss/${c.id}`) }}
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
                          {c.owner_id === session.user.id ? <span className="tiny-tag neutral">我</span> : null}
                          <span className="comment-time">{formatDateTime(c.created_at)}</span>
                          {canDel ? (
                            <button
                              type="button"
                              className="comment-del"
                              aria-label="删除留言"
                              onClick={(e) => { e.stopPropagation(); setLoungeToDelete(c) }}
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
                <button type="button" className="btn btn-secondary btn-block btn-sm" onClick={() => navigate('/discuss')}>
                  查看全部帖子
                </button>
              </div>
            )}
          </section>

          {leaderboard.length > 0 ? (
            <section className="section">
              <div className="section-head">
                <h2>贡献排行榜</h2>
                <span className="section-note">共享的题库越多，排名越靠前</span>
              </div>
              <div className="card leaderboard-card">
                {leaderboard.slice(0, 8).map((row, i) => (
                  <div key={row.owner_id} className={`lb-row ${row.owner_id === session.user.id ? 'me' : ''}`}>
                    <span className={`lb-rank rank-${i + 1}`}>{i + 1}</span>
                    <span className="lb-avatar">{row.name.slice(0, 1)}</span>
                    <span className="lb-main">
                      <strong>
                        {row.name}
                        {row.owner_id === session.user.id ? '（我）' : ''}
                      </strong>
                      <small>
                        共享 {row.banks} 个题库 · {row.questions} 道题
                      </small>
                    </span>
                    {i === 0 ? (
                      <span className="lb-crown" aria-label="贡献第一名">
                        <Icon name="trophy" size={18} />
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {sharedFromOthers.length > 0 ? (
            <section className="section">
              <div className="section-head">
                <h2>共享题库</h2>
                <button type="button" className="link-btn" onClick={() => navigate('/banks')}>
                  全部 {sharedFromOthers.length} 个 <Icon name="chevronRight" size={16} />
                </button>
              </div>
              <div className="bank-grid">
                {topShared.map((bank) => {
                  const sum = summarizeStats(stats, bank.id)
                  const mastery = bank.question_count ? Math.round((sum.answered / bank.question_count) * 100) : 0
                  return (
                    <button
                      type="button"
                      key={bank.id}
                      className="card bank-card bank-card-btn"
                      onClick={() => navigate(`/bank/${bank.id}`)}
                    >
                      <div className="bank-card-top">
                        <BankBadge subject={bank.subject} title={bank.title} size={48} />
                        <span className="shared-pill">
                          <Icon name="users" size={13} />
                          共享
                        </span>
                      </div>
                      <div className="bank-card-title">{bank.title}</div>
                      <div className="bank-card-meta">
                        {bank.subject ? <span className="meta-chip">{bank.subject}</span> : null}
                        <span>{bank.question_count} 题</span>
                        <span>{sum.answered ? `正确率 ${sum.accuracy}%` : '还没开始'}</span>
                      </div>
                      <div className="progress-track">
                        <span className="progress-fill" style={{ width: `${mastery}%` }} />
                      </div>
                      <div className="bank-card-foot">
                        <span>{bank.author_name ? `由 ${bank.author_name} 共享` : '同学共享'}</span>
                        <span>已练 {sum.answered}/{bank.question_count}</span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>
          ) : null}

          <section className="section">
            <div className="section-head">
              <h2>我的题库</h2>
              {myBanks.length > 0 ? (
                <button type="button" className="link-btn" onClick={() => navigate('/banks')}>
                  全部 {myBanks.length} 个 <Icon name="chevronRight" size={16} />
                </button>
              ) : null}
            </div>

            {loading ? (
              <div className="bank-grid">
                {[0, 1].map((i) => (
                  <div className="card bank-card" key={i}>
                    <Skeleton height={48} width={48} radius={14} />
                    <Skeleton height={18} width="70%" />
                    <Skeleton height={14} width="45%" />
                  </div>
                ))}
              </div>
            ) : myBanks.length === 0 ? (
              sharedFromOthers.length > 0 ? (
                <div className="card compact-cta">
                  <div>
                    <strong>也可以上传自己的资料</strong>
                    <p>配好你自己的 AI 后，上传文档就能生成专属题库，还能共享给同学一起刷</p>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/upload')}>
                    <Icon name="upload" size={17} />
                    上传
                  </button>
                </div>
              ) : (
                <div className="card onboard-card">
                  <div className="onboard-head">
                    <span className="icon-badge" style={{ width: 52, height: 52, borderRadius: 16, background: 'color-mix(in srgb, var(--indigo) 13%, transparent)', color: 'var(--indigo)' }}>
                      <Icon name="sparkles" size={26} />
                    </span>
                    <div>
                      <h3>三步，把资料变成题库</h3>
                      <p>往年卷、题库文档、复习提纲都能用</p>
                    </div>
                  </div>
                  <ol className="onboard-steps">
                    <li>
                      <b>1</b>
                      <div><strong>上传文档</strong><span>PDF、Word、TXT，或者直接粘贴文字</span></div>
                    </li>
                    <li>
                      <b>2</b>
                      <div><strong>AI 自动拆题</strong><span>整理题干、选项、答案和解析</span></div>
                    </li>
                    <li>
                      <b>3</b>
                      <div><strong>反复刷、看进度</strong><span>刷题、背题、模拟考、错题本，还能共享给同学</span></div>
                    </li>
                  </ol>
                  <button type="button" className="btn btn-primary btn-block" onClick={() => navigate('/upload')}>
                    <Icon name="upload" size={20} />
                    上传第一份文档
                  </button>
                </div>
              )
            ) : (
              <div className="bank-grid">
                {topMine.map((bank) => {
                  const sum = summarizeStats(stats, bank.id)
                  const mastery = bank.question_count ? Math.round((sum.answered / bank.question_count) * 100) : 0
                  return (
                    <button
                      type="button"
                      key={bank.id}
                      className="card bank-card bank-card-btn"
                      onClick={() => navigate(`/bank/${bank.id}`)}
                    >
                      <div className="bank-card-top">
                        <BankBadge subject={bank.subject} title={bank.title} size={48} />
                        {bank.is_public ? (
                          <span className="shared-pill">
                            <Icon name="users" size={13} />
                            共享中
                          </span>
                        ) : (
                          <Icon name="chevronRight" size={18} color="var(--text-3)" />
                        )}
                      </div>
                      <div className="bank-card-title">{bank.title}</div>
                      <div className="bank-card-meta">
                        {bank.subject ? <span className="meta-chip">{bank.subject}</span> : null}
                        <span>{bank.question_count} 题</span>
                        <span>{sum.answered ? `正确率 ${sum.accuracy}%` : '还没开始'}</span>
                      </div>
                      <div className="progress-track">
                        <span className="progress-fill" style={{ width: `${mastery}%` }} />
                      </div>
                      <div className="bank-card-foot">
                        <span>已练 {sum.answered}/{bank.question_count}</span>
                        <span>{mastery}%</span>
                      </div>
                    </button>
                  )
                })}
                {myBanks.length <= 2 ? (
                  <button type="button" className="bank-card bank-card-add" onClick={() => navigate('/upload')}>
                    <span className="add-circle"><Icon name="plus" size={24} /></span>
                    <span>新建题库</span>
                  </button>
                ) : null}
              </div>
            )}
          </section>
        </div>
      </div>

      {paletteOpen ? (
        <div className="modal-backdrop hero-sheet-backdrop" onClick={() => setPaletteOpen(false)}>
          <div
            className="hero-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hero-sheet-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hero-sheet-head">
              <div>
                <h3 id="hero-sheet-title">主页卡片配色</h3>
                <p>默认跟随外观自动配色，也可以固定一套或每次随机。</p>
              </div>
              <button
                type="button"
                className="icon-btn subtle hero-sheet-close"
                onClick={() => setPaletteOpen(false)}
                aria-label="关闭"
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <button
              type="button"
              className={`hero-random-row ${hero.pref === 'default' ? 'active' : ''}`}
              aria-pressed={hero.pref === 'default'}
              onClick={chooseHeroDefault}
            >
              <span className="hero-random-icon">
                <Icon name="sparkles" size={18} />
              </span>
              <span className="hero-random-main">
                <strong>跟随外观</strong>
                <small>浅色 星海蓝 · 深色 暮夜蓝 · 护眼 暖茶</small>
              </span>
              {hero.pref === 'default' ? (
                <span className="hero-check">
                  <Icon name="check" size={15} strokeWidth={2.4} />
                </span>
              ) : null}
            </button>

            <button
              type="button"
              className={`hero-random-row ${hero.pref === 'random' ? 'active' : ''}`}
              aria-pressed={hero.pref === 'random'}
              onClick={chooseHeroRandom}
            >
              <span className="hero-random-icon">
                <Icon name="shuffle" size={18} />
              </span>
              <span className="hero-random-main">
                <strong>每次随机</strong>
                <small>每次打开主页，随机换一套配色</small>
              </span>
              {hero.pref === 'random' ? (
                <span className="hero-check">
                  <Icon name="check" size={15} strokeWidth={2.4} />
                </span>
              ) : null}
            </button>

            <div className="hero-sheet-sub">
              <span>固定配色</span>
              <em>
                当前：
                {hero.pref === 'default'
                  ? `跟随外观 · ${activeHero.name}`
                  : hero.pref === 'random'
                    ? `随机 · ${activeHero.name}`
                    : activeHero.name}
              </em>
            </div>

            <div className="hero-choice-grid" role="radiogroup" aria-label="固定配色">
              {HERO_PALETTES.map((p) => {
                const selected = hero.pref === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`hero-choice ${selected ? 'active' : ''}`}
                    onClick={() => chooseHeroPalette(p.id)}
                  >
                    <span
                      className="hero-choice-swatch"
                      style={{ background: eyeActive ? p.eyeSwatch : p.swatch }}
                    >
                      {selected ? <Icon name="check" size={14} strokeWidth={2.6} /> : null}
                    </span>
                    <span className="hero-choice-name">
                      <span>{p.name}</span>
                      {p.eyeHint ? <small>护眼推荐</small> : null}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={!!loungeToDelete}
        title="删除这条留言？"
        message="删除后无法恢复。"
        confirmText="删除"
        danger
        busy={deletingLounge}
        onCancel={() => setLoungeToDelete(null)}
        onConfirm={confirmDeleteLounge}
      />
    </div>
  )
}