import { useEffect, useMemo, useState } from 'react'
import type { ParsedQuestion } from '../types'
import type { ThemePref } from './Profile'
import { Logo } from '../components/ui'
import { Icon, type IconName } from '../components/Icons'
import MathText, { ReadableMathText } from '../components/MathText'
import { answerText, greeting } from '../lib/utils'
import { sampleQuestions, sampleBank } from '../lib/guestBank'
import CourseLibrary from './CourseLibrary'

interface GuestProps {
  theme: ThemePref
  onThemeChange: (t: ThemePref) => void
  onLogin: () => void
  eyeActive: boolean
  onToggleEye: () => void
}

type GuestPage = 'home' | 'banks' | 'materials' | 'profile' | 'practice'
type PracticeMode = 'order' | 'random' | 'study'

const TYPE_LABEL: Record<string, string> = {
  single: '单选题',
  multiple: '多选题',
  judge: '判断题',
  fill: '填空题',
  term: '名词解释',
  essay: '简答 / 计算',
}

const THEME_HINTS: Record<ThemePref, string> = {
  system: '跟随设备外观，自动切换浅色或深色。',
  light: '明亮清爽的默认界面。',
  dark: '夜间低亮度，减少屏幕刺眼。',
  eye: '暖纸底色与柔和对比，降低蓝光刺激，适合长时间刷题。',
}

function parseGuestRoute(): { page: GuestPage; mode: PracticeMode } {
  const raw = location.hash.replace(/^#\/?/, '')
  const [pathPart, queryPart] = raw.split('?')
  const segs = pathPart.split('/').filter(Boolean)
  const params = new URLSearchParams(queryPart || '')
  const modeParam = params.get('mode')
  const mode: PracticeMode = modeParam === 'random' || modeParam === 'study' ? modeParam : 'order'
  if (segs[0] === 'banks') return { page: 'banks', mode: 'order' }
  if (segs[0] === 'materials') return { page: 'materials', mode: 'order' }
  if (segs[0] === 'profile') return { page: 'profile', mode: 'order' }
  if (segs[0] === 'guest-practice') return { page: 'practice', mode }
  return { page: 'home', mode: 'order' }
}

function normalizeAnswer(s: string): string {
  return s.trim().toLowerCase().replace(/[\s，。,.．、]+/g, '').replace(/[＋]/g, '+')
}

function fillGroups(q: ParsedQuestion): string[][] {
  if (q.answer_groups?.length) return q.answer_groups
  return q.answer.map((a) => [a])
}

function checkFill(q: ParsedQuestion, values: string[]): boolean {
  const groups = fillGroups(q)
  const filled = groups.map((_, i) => normalizeAnswer(values[i] || ''))
  const ok = (v: string, group: string[]) => !!v && group.some((g) => normalizeAnswer(g) === v)
  if (q.fill_mode === 'any_order') {
    const used = new Set<number>()
    const match = (i: number): boolean => {
      if (i >= groups.length) return true
      return groups[i].some((g) => {
        const target = normalizeAnswer(g)
        for (let j = 0; j < filled.length; j++) {
          if (!used.has(j) && filled[j] === target) {
            used.add(j)
            if (match(i + 1)) return true
            used.delete(j)
          }
        }
        return false
      })
    }
    return match(0)
  }
  return groups.every((group, i) => ok(filled[i], group))
}

function GuestTopNav({ page, navigate, onLogin, eyeActive, onToggleEye }: {
  page: GuestPage
  navigate: (path: string) => void
  onLogin: () => void
  eyeActive: boolean
  onToggleEye: () => void
}) {
  const navItems: Array<{ key: 'home' | 'banks' | 'materials' | 'profile'; label: string; icon: IconName; path: string }> = [
    { key: 'home', label: '首页', icon: 'home', path: '/' },
    { key: 'banks', label: '题库', icon: 'library', path: '/banks' },
    { key: 'materials', label: '资料库', icon: 'folder', path: '/materials' },
    { key: 'profile', label: '我的', icon: 'user', path: '/profile' },
  ]
  const active = page === 'practice' ? 'banks' : page
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="topbar-brand" onClick={() => navigate('/')}>
            <Logo size={30} />
            <span>刷题搭子</span>
          </button>
          <nav className="topnav" aria-label="主导航">
            {navItems.map((it) => (
              <button
                type="button"
                key={it.key}
                className={`topnav-link ${active === it.key ? 'active' : ''}`}
                onClick={() => navigate(it.path)}
              >
                {it.label}
              </button>
            ))}
          </nav>
          <div className="topbar-right">
            <button
              type="button"
              className={`icon-btn eye-toggle ${eyeActive ? 'active' : ''}`}
              onClick={onToggleEye}
              aria-label={eyeActive ? '关闭护眼模式' : '开启护眼模式'}
              title={eyeActive ? '关闭护眼模式' : '护眼模式'}
            >
              <Icon name="eye" size={19} />
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={onLogin}>
              登录 / 注册
            </button>
            <button type="button" className="avatar-btn" onClick={() => navigate('/profile')} aria-label="我的">
              访
            </button>
          </div>
        </div>
      </header>
      <nav className="tabbar" aria-label="底部导航">
        {navItems.map((it) => (
          <button
            type="button"
            key={it.key}
            className={`tab-item ${active === it.key ? 'active' : ''}`}
            onClick={() => navigate(it.path)}
          >
            <span className="tab-icon"><Icon name={it.icon} size={24} /></span>
            <span>{it.label}</span>
          </button>
        ))}
      </nav>
    </>
  )
}

function GuestHome({ navigate, eyeActive, onToggleEye }: Pick<GuestProps, 'eyeActive' | 'onToggleEye'> & { navigate: (path: string) => void }) {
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
              title={eyeActive ? '关闭护眼模式' : '开启护眼模式'}
            >
              <Icon name="eye" size={19} />
            </button>
            <button type="button" className="avatar-btn" onClick={() => navigate('/profile')} aria-label="我的">
              访
            </button>
          </div>
        </div>

        <div className="page-enter">
          <section className="hero-card" data-hero="blue">
            <div className="hero-glow" aria-hidden="true" />
            <span className="hero-sheen" aria-hidden="true" />
            <div className="guest-hero">
              <div className="guest-hero-row">
                <p className="hero-eyebrow">{greeting()}，访客</p>
                <span className="guest-mode-pill">访客模式</span>
              </div>
              <h1 className="hero-title">把资料变成能刷的题</h1>
              <p className="guest-hero-sub">上传 PDF / Word 真题，自动整理成题库</p>
            </div>
            <div className="hero-actions">
              <button type="button" className="hero-btn light" onClick={() => navigate('/guest-practice?mode=order')}>
                <Icon name="bolt" size={18} strokeWidth={2.2} />
                试刷 12 题
              </button>
              <button type="button" className="hero-btn ghost" onClick={() => navigate('/materials')}>
                逛资料库
              </button>
            </div>
          </section>

          <p className="guest-footnote">
            <Icon name="eye" size={13} />
            练习记录不会保存，刷新页面后清空
          </p>

          <section className="section">
            <div className="section-head">
              <h2>体验题库</h2>
            </div>
            <div className="card guest-bank-card">
              <div className="guest-bank-top">
                <span className="guest-bank-icon"><Icon name="book" size={24} /></span>
                <div>
                  <strong>测量学入门</strong>
                  <small>12 道题 · 6 种题型</small>
                </div>
              </div>
              <div className="guest-bank-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/guest-practice?mode=order')}>
                  顺序练习
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/guest-practice?mode=random')}>
                  随机练习
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/guest-practice?mode=study')}>
                  背题模式
                </button>
              </div>
            </div>
          </section>

          <section className="section">
            <div className="section-head">
              <h2>资料库</h2>
            </div>
            <button type="button" className="card guest-library-card" onClick={() => navigate('/materials')}>
              <span className="guest-bank-icon"><Icon name="folder" size={24} /></span>
              <span className="guest-library-main">
                <strong>课程资料</strong>
                <small>28 门课程 · 341 份资料</small>
              </span>
              <Icon name="chevronRight" size={18} color="var(--text-3)" />
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}

function GuestBanks({ navigate }: { navigate: (path: string) => void }) {
  return (
    <div className="page">
      <div className="container page-enter">
        <div className="title-row">
          <div>
            <h1 className="large-title">题库</h1>
            <p className="large-sub">12 道体验题，登录后可导入自己的题库</p>
          </div>
        </div>
        <div className="card guest-bank-card">
          <div className="guest-bank-top">
            <span className="guest-bank-icon"><Icon name="book" size={24} /></span>
            <div>
              <strong>测量学入门</strong>
              <small>12 道题 · 6 种题型</small>
            </div>
          </div>
          <div className="guest-bank-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/guest-practice?mode=order')}>
              顺序练习
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/guest-practice?mode=random')}>
              随机练习
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/guest-practice?mode=study')}>
              背题模式
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function GuestProfile({ theme, onThemeChange, onLogin }: Pick<GuestProps, 'theme' | 'onThemeChange' | 'onLogin'>) {
  return (
    <div className="page">
      <div className="container narrow page-enter">
        <div className="title-row">
          <div>
            <h1 className="large-title">我的</h1>
            <p className="large-sub">当前以访客身份浏览</p>
          </div>
        </div>
        <section className="card guest-profile-card">
          <span className="avatar-btn guest-avatar">访</span>
          <div className="guest-profile-main">
            <strong>访客</strong>
            <p>练习记录不会保存，刷新页面后清空</p>
          </div>
        </section>
        <button type="button" className="btn btn-primary btn-block guest-login-btn" onClick={onLogin}>
          登录 / 注册账号
        </button>

        <section className="section">
          <div className="section-head"><h2>外观</h2></div>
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
      </div>
    </div>
  )
}

function GuestPractice({ mode, navigate, onLogin }: { mode: PracticeMode; navigate: (path: string) => void; onLogin: () => void }) {
  const imageUrl = useMemo(() => {
    try {
      return sampleBank().images['水准路线']
    } catch {
      return ''
    }
  }, [])
  const [round, setRound] = useState(0)
  const [order, setOrder] = useState<number[]>(() => {
    const base = sampleQuestions.map((_, i) => i)
    if (mode !== 'random') return base
    return [...base].sort(() => Math.random() - 0.5)
  })
  const [idx, setIdx] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  const [fillValues, setFillValues] = useState<string[]>([])
  const [submitted, setSubmitted] = useState(mode === 'study')
  const [correct, setCorrect] = useState<boolean | null>(null)
  const [records, setRecords] = useState<Record<number, boolean | null>>({})
  const [done, setDone] = useState(false)

  const qIndex = order[idx] ?? 0
  const q = sampleQuestions[qIndex]
  const subjective = q.type === 'term' || q.type === 'essay'
  const groups = fillGroups(q)
  const blanks = q.type === 'fill' ? Math.max(groups.length, (q.stem.match(/_{2,}|＿{2,}/g) || []).length, 1) : 0

  const answeredCount = Object.values(records).filter((v) => v !== null).length
  const correctCount = Object.values(records).filter((v) => v === true).length
  const accuracy = answeredCount ? Math.round((correctCount / answeredCount) * 100) : null

  function resetQuestion() {
    setSelected([])
    setFillValues([])
    setCorrect(null)
    setSubmitted(mode === 'study')
  }

  function finishQuestion(ok: boolean | null) {
    setRecords((prev) => ({ ...prev, [qIndex]: ok }))
    setCorrect(ok)
    setSubmitted(true)
  }

  function chooseOption(key: string) {
    if (submitted || mode === 'study') return
    if (q.type === 'multiple') {
      setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
      return
    }
    setSelected([key])
    const ok = q.answer.length === 1 && q.answer[0] === key
    finishQuestion(ok)
  }

  function submitMultiple() {
    if (!selected.length) return
    const ok = q.answer.length === selected.length && q.answer.every((a) => selected.includes(a))
    finishQuestion(ok)
  }

  function submitFill() {
    finishQuestion(checkFill(q, fillValues))
  }

  function selfJudge(ok: boolean) {
    setRecords((prev) => ({ ...prev, [qIndex]: ok }))
    setCorrect(ok)
    setSubmitted(true)
  }

  function next() {
    if (idx + 1 >= order.length) {
      setDone(true)
      window.scrollTo({ top: 0 })
      return
    }
    setIdx((n) => n + 1)
    resetQuestion()
    window.scrollTo({ top: 0 })
  }

  function restart() {
    const base = sampleQuestions.map((_, i) => i)
    const nextOrder = mode === 'random' ? [...base].sort(() => Math.random() - 0.5) : base
    setOrder(nextOrder)
    setIdx(0)
    setRecords({})
    setDone(false)
    setRound((n) => n + 1)
    resetQuestion()
    window.scrollTo({ top: 0 })
  }

  if (done) {
    const total = order.length
    const answered = Object.keys(records).length
    return (
      <div className="guest-quiz">
        <div className="quiz-topbar">
          <button type="button" className="icon-btn" aria-label="退出体验" onClick={() => navigate('/banks')}>
            <Icon name="close" size={22} />
          </button>
          <div className="quiz-top-mid">
            <span className="quiz-mode">访客体验</span>
            <span className="quiz-count">本轮完成</span>
          </div>
          <div className="quiz-top-actions" />
        </div>
        <div className="guest-result-wrap">
          <div className="card guest-result">
            <span className="guest-result-icon"><Icon name="trophy" size={30} /></span>
            <h2>这一轮体验结束</h2>
            <p className="guest-result-sub">访客记录不会保存</p>
            <div className="guest-result-stats">
              <div><b>{total}</b><span>本轮题数</span></div>
              <div><b>{answered}</b><span>已作答</span></div>
              <div><b>{accuracy === null ? '—' : `${accuracy}%`}</b><span>正确率</span></div>
            </div>
            <div className="guest-result-actions">
              <button type="button" className="btn btn-primary btn-block" onClick={restart}>
                <Icon name="repeat" size={17} />
                再来一轮
              </button>
              <button type="button" className="btn btn-secondary btn-block" onClick={onLogin}>
                登录保存学习进度
              </button>
              <button type="button" className="btn btn-ghost btn-block" onClick={() => navigate('/banks')}>
                返回题库
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const isCorrect = correct === true
  const showAnswer = submitted
  return (
    <div className="guest-quiz" key={`${round}-${qIndex}`}>
      <div className="quiz-topbar">
        <button type="button" className="icon-btn" aria-label="退出体验" onClick={() => navigate('/banks')}>
          <Icon name="close" size={22} />
        </button>
        <div className="quiz-top-mid">
          <span className="quiz-mode">{mode === 'study' ? '背题模式' : mode === 'random' ? '随机练习' : '顺序练习'}</span>
          <span className="quiz-count">{idx + 1} / {order.length}</span>
        </div>
        <div className="quiz-top-actions" />
      </div>
      <div className="quiz-progress">
        <span style={{ width: `${((idx + 1) / order.length) * 100}%` }} />
      </div>

      <div className="guest-quiz-body">
        <div className="card guest-quiz-card">
          <div className="guest-quiz-head">
            <div className="guest-quiz-chips">
              <span className="type-chip guest-type-chip" style={{ color: 'var(--blue)', background: 'color-mix(in srgb, var(--blue) 12%, transparent)' }}>
                {TYPE_LABEL[q.type] || '题目'}
              </span>
            </div>
            <span className="guest-live-stat">
              <Icon name="target" size={14} />
              本轮正确率 {accuracy === null ? '—' : `${accuracy}%`}
            </span>
          </div>

          <div className="guest-stem">
            <ReadableMathText text={q.stem} />
            {q.image && q.image === '水准路线' && imageUrl ? (
              <img className="guest-quiz-image" src={imageUrl} alt="A、T、B 水准路线示意图" />
            ) : null}
          </div>

          {q.type === 'fill' ? (
            <div className="guest-fill-list">
              {Array.from({ length: blanks }).map((_, i) => (
                <label key={i} className="guest-fill-field">
                  <span>第 {i + 1} 空</span>
                  <input
                    type="text"
                    value={fillValues[i] || ''}
                    disabled={submitted}
                    autoComplete="off"
                    onChange={(e) => {
                      const value = e.target.value
                      setFillValues((prev) => {
                        const nextVal = [...prev]
                        nextVal[i] = value
                        return nextVal
                      })
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !submitted && fillValues.some((v) => v.trim())) submitFill()
                    }}
                  />
                </label>
              ))}
            </div>
          ) : null}

          {q.options.length > 0 ? (
            <div className="opt-list guest-opt-list" role="group" aria-label="选项">
              {q.options.map((o) => {
                const picked = selected.includes(o.key)
                const isAns = q.answer.includes(o.key)
                const cls = showAnswer
                  ? isAns
                    ? 'guest-opt correct'
                    : picked
                      ? 'guest-opt wrong'
                      : 'guest-opt dim'
                  : picked
                    ? 'guest-opt picked'
                    : 'guest-opt'
                return (
                  <button
                    key={o.key}
                    type="button"
                    className={cls}
                    disabled={showAnswer}
                    aria-pressed={picked}
                    onClick={() => chooseOption(o.key)}
                  >
                    <span className="opt-badge guest-opt-badge">{q.type === 'judge' ? (o.key === 'T' ? '对' : '错') : o.key}</span>
                    <span className="opt-text"><MathText text={o.text} /></span>
                    {showAnswer && isAns ? <span className="opt-mark correct"><Icon name="check" size={18} /></span> : null}
                    {showAnswer && picked && !isAns ? <span className="opt-mark wrong"><Icon name="close" size={18} /></span> : null}
                  </button>
                )
              })}
            </div>
          ) : null}

          {showAnswer ? (
            <div className={`guest-feedback ${mode === 'study' ? 'study' : isCorrect ? 'ok' : 'bad'}`}>
              <div className="guest-feedback-head">
                <span className="guest-feedback-icon"><Icon name={mode === 'study' ? 'book' : isCorrect ? 'check' : 'alert'} size={18} /></span>
                <strong>{mode === 'study' ? '参考答案' : isCorrect ? '回答正确' : '回答错误'}</strong>
              </div>
              <div className="guest-feedback-answer">
                <span>正确答案</span>
                <b>{answerText({ ...q, id: 0, bank_id: 0, order_index: 0 })}</b>
              </div>
              {q.explanation ? (
                <div className="guest-feedback-explain">
                  <span>解析</span>
                  <p><ReadableMathText text={q.explanation} /></p>
                </div>
              ) : null}
              {subjective && mode !== 'study' && correct === null ? (
                <div className="guest-self-judge">
                  <span>对照参考答案自评</span>
                  <div>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => selfJudge(true)}>答对了</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => selfJudge(false)}>没答对</button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="quiz-bottom guest-quiz-bottom">
        <div className="quiz-bottom-inner">
          {!submitted && q.type === 'multiple' ? (
            <button type="button" className="btn btn-primary btn-block" disabled={!selected.length} onClick={submitMultiple}>
              提交答案
            </button>
          ) : !submitted && q.type === 'fill' ? (
            <button type="button" className="btn btn-primary btn-block" disabled={!fillValues.some((v) => v.trim())} onClick={submitFill}>
              提交答案
            </button>
          ) : !submitted && subjective ? (
            <button type="button" className="btn btn-primary btn-block" onClick={() => finishQuestion(null)}>
              查看参考答案
            </button>
          ) : !submitted ? (
            <button type="button" className="btn btn-primary btn-block" disabled>
              选择一个答案
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-block" onClick={next}>
              {idx + 1 >= order.length ? '查看本轮结果' : '下一题'}
              <Icon name="arrowRight" size={17} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export default function GuestApp({ theme, onThemeChange, onLogin, eyeActive, onToggleEye }: GuestProps) {
  const [route, setRoute] = useState(() => parseGuestRoute())

  useEffect(() => {
    const onChange = () => {
      setRoute(parseGuestRoute())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  function navigate(path: string) {
    const target = path.startsWith('/') ? path : `/${path}`
    if (location.hash === `#${target}`) {
      setRoute(parseGuestRoute())
      window.scrollTo({ top: 0 })
      return
    }
    location.hash = `#${target}`
  }

  const showNav = route.page !== 'practice'
  return (
    <div className="app guest-app">
      {showNav ? (
        <GuestTopNav page={route.page} navigate={navigate} onLogin={onLogin} eyeActive={eyeActive} onToggleEye={onToggleEye} />
      ) : null}
      <main>
        {route.page === 'home' ? <GuestHome navigate={navigate} eyeActive={eyeActive} onToggleEye={onToggleEye} /> : null}
        {route.page === 'banks' ? <GuestBanks navigate={navigate} /> : null}
        {route.page === 'materials' ? <CourseLibrary /> : null}
        {route.page === 'profile' ? <GuestProfile theme={theme} onThemeChange={onThemeChange} onLogin={onLogin} /> : null}
        {route.page === 'practice' ? <GuestPractice mode={route.mode} navigate={navigate} onLogin={onLogin} /> : null}
      </main>
    </div>
  )
}
