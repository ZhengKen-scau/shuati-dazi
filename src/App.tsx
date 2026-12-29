import { useCallback, useEffect, useRef, useState } from 'react'
import type { CloudSession } from '@tencent-ai/workbuddy-cloud-sdk'
import { cloud } from './cloud'
import { getMyProfile, logLogin, touchPresence } from './lib/db'
import { getCachedAvatar, setCachedProfile } from './lib/profile'
import type { Route } from './types'
import { displayName, isValidNickname } from './lib/utils'
import { Logo } from './components/ui'
import { Icon, type IconName } from './components/Icons'
import Login from './pages/Login'
import Home from './pages/Home'
import Banks from './pages/Banks'
import Upload from './pages/Upload'
import BankDetail from './pages/BankDetail'
import Practice from './pages/Practice'
import Profile, { type ThemePref } from './pages/Profile'
import ProfileEdit from './pages/ProfileEdit'
import Records from './pages/Records'
import AdminLogins from './pages/AdminLogins'
import Discussion from './pages/Discussion'
import GuestApp from './pages/GuestApp'
import CourseLibrary from './pages/CourseLibrary'

interface ToastItem {
  id: number
  text: string
  kind: 'info' | 'success' | 'error'
}

function parseRoute(): Route {
  const raw = location.hash.replace(/^#\/?/, '')
  const [pathPart, queryPart] = raw.split('?')
  const segs = pathPart.split('/').filter(Boolean)
  const query: Record<string, string> = {}
  new URLSearchParams(queryPart || '').forEach((v, k) => {
    query[k] = v
  })
  if (segs[0] === 'banks') {
    const f = segs[1]
    const filter = f === 'shared' || f === 'mine' || f === 'favorite' || f === 'all' ? f : undefined
    return filter ? { name: 'banks', filter } : { name: 'banks' }
  }
  if (segs[0] === 'upload') return { name: 'upload', query }
  if (segs[0] === 'materials') return { name: 'materials' }
  if (segs[0] === 'profile' && segs[1] === 'avatar') return { name: 'profileEdit', field: 'avatar' }
  if (segs[0] === 'profile' && segs[1] === 'nickname') return { name: 'profileEdit', field: 'nickname' }
  if (segs[0] === 'profile' && segs[1] === 'avatar') return { name: 'profileEdit', field: 'avatar' }
  if (segs[0] === 'profile' && segs[1] === 'nickname') return { name: 'profileEdit', field: 'nickname' }
  if (segs[0] === 'admin' && segs[1] === 'logins') return { name: 'adminLogins' }
  if (segs[0] === 'records') return { name: 'records' }
  if (segs[0] === 'profile') return { name: 'profile' }
  if (segs[0] === 'bank' && segs[1] && segs[2] === 'discuss') {
    return { name: 'discuss', bankId: Number(segs[1]), threadId: segs[3] ? Number(segs[3]) : undefined }
  }
  if (segs[0] === 'discuss') return { name: 'discuss', threadId: segs[1] ? Number(segs[1]) : undefined }
  if (segs[0] === 'bank' && segs[1]) return { name: 'bank', id: Number(segs[1]) }
  if (segs[0] === 'practice' && segs[1]) return { name: 'practice', id: Number(segs[1]), query }
  return { name: 'home' }
}

function readTheme(): ThemePref {
  try {
    const t = localStorage.getItem('st_theme')
    if (t === 'light' || t === 'dark' || t === 'system' || t === 'eye') return t
  } catch {
    /* ignore */
  }
  return 'system'
}

export default function App() {
  const [booting, setBooting] = useState(true)
  const [session, setSession] = useState<CloudSession | null>(null)
  const [guest, setGuest] = useState(() => {
    try {
      return sessionStorage.getItem('st_guest') === '1'
    } catch {
      return false
    }
  })
  const [authError, setAuthError] = useState('')
  const [route, setRoute] = useState<Route>(() => parseRoute())
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [theme, setTheme] = useState<ThemePref>(() => readTheme())
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  )
  const [profileGate, setProfileGate] = useState<{ userId: string; status: 'needs' | 'ready' | 'error' } | null>(null)
  const [profileAttempt, setProfileAttempt] = useState(0)
  const toastId = useRef(0)
  const scrollMemo = useRef<Record<string, number>>({})
  const loggedRef = useRef('')

  const toast = useCallback((text: string, kind: 'info' | 'success' | 'error' = 'info') => {
    const id = ++toastId.current
    setToasts((prev) => [...prev.slice(-2), { id, text, kind }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 2800)
  }, [])

  const enterGuest = useCallback(() => {
    try {
      sessionStorage.setItem('st_guest', '1')
    } catch {
      /* ignore */
    }
    setGuest(true)
    if (location.hash !== '#/') location.hash = '#/'
  }, [])

  const leaveGuest = useCallback(() => {
    try {
      sessionStorage.removeItem('st_guest')
    } catch {
      /* ignore */
    }
    setGuest(false)
    if (location.hash !== '#/') location.hash = '#/'
  }, [])

  const navigate = useCallback((path: string) => {
    const target = path.startsWith('/') ? path : `/${path}`
    scrollMemo.current[location.hash || '#/'] = window.scrollY
    if (location.hash === `#${target}`) {
      // Re-run the same route if nothing changed
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    location.hash = `#${target}`
  }, [])

  // Keep the scroll position when coming back from a practice round (e.g. to a
  // bank detail page the user had scrolled down before entering a mode).
  useEffect(() => {
    const saved = scrollMemo.current[location.hash || '#/']
    if (!saved || saved < 1) {
      window.scrollTo({ top: 0 })
      return
    }
    const timers = [40, 220, 520].map((ms) =>
      window.setTimeout(() => window.scrollTo({ top: saved }), ms),
    )
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [route])

  // Hash routing
  useEffect(() => {
    const onHash = () => setRoute(parseRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!session || loggedRef.current === session.user.id) return
    loggedRef.current = session.user.id
    void logLogin(displayName(session.user)).catch(() => {
      /* login tracking is best-effort */
    })
  }, [session])

  // Keep the "online now" presence alive from any page, not only Home.
  useEffect(() => {
    if (!session) return
    const beat = () => {
      if (document.visibilityState !== 'visible') return
      void touchPresence().catch(() => {
        /* presence heartbeat is best-effort */
      })
    }
    beat()
    const timer = window.setInterval(beat, 20000)
    window.addEventListener('focus', beat)
    document.addEventListener('visibilitychange', beat)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', beat)
      document.removeEventListener('visibilitychange', beat)
    }
  }, [session?.user.id])

  // Load the editable profile (nickname / avatar). Every account must set a
  // real nickname before it can use the app — missing or default names are blocked.
  useEffect(() => {
    if (!session) {
      setProfileGate(null)
      return
    }
    const uid = session.user.id
    let cancelled = false
    setProfileGate(null)
    getMyProfile()
      .then((p) => {
        if (cancelled) return
        if (!p || !isValidNickname(p.display_name)) {
          setProfileGate({ userId: uid, status: 'needs' })
          return
        }
        setCachedProfile(p)
        setSession((prev) => (prev ? { ...prev, user: { ...prev.user, name: p.display_name } } : prev))
        setProfileGate({ userId: uid, status: 'ready' })
      })
      .catch(() => {
        if (!cancelled) setProfileGate({ userId: uid, status: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [session?.user.id, profileAttempt])

  // Theme
  const changeTheme = useCallback((next: ThemePref) => {
    setTheme((prev) => {
      if (next === 'eye' && prev !== 'eye') {
        try {
          localStorage.setItem('st_theme_before_eye', prev)
        } catch {
          /* ignore */
        }
      }
      return next
    })
  }, [])

  const toggleEye = useCallback(() => {
    if (theme === 'eye') {
      let prev: ThemePref = 'system'
      try {
        const saved = localStorage.getItem('st_theme_before_eye')
        if (saved === 'light' || saved === 'dark' || saved === 'system') prev = saved
      } catch {
        /* ignore */
      }
      changeTheme(prev)
    } else {
      changeTheme('eye')
    }
  }, [theme, changeTheme])

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', theme)
    try {
      localStorage.setItem('st_theme', theme)
    } catch {
      /* ignore */
    }
  }, [theme])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemDark(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const appearance: 'light' | 'dark' | 'eye' =
    theme === 'eye' ? 'eye' : theme === 'dark' || (theme === 'system' && systemDark) ? 'dark' : 'light'

  // Auth bootstrap + OAuth callback
  useEffect(() => {
    let cancelled = false
    async function boot() {
      const url = new URL(location.href)
      const hasCb = url.searchParams.has('code') || url.searchParams.has('error')
      if (hasCb) {
        const provider = url.searchParams.get('provider')
        if (provider !== 'wechat') {
          setAuthError('登录回调不完整，请重新登录')
        } else {
          const handler = (cloud.auth as unknown as { handleWechatWebCallback?: () => Promise<{ data?: CloudSession | null; error?: { message?: string } }> }).handleWechatWebCallback
          if (typeof handler !== 'function') {
            setAuthError('当前登录组件不支持微信登录，请刷新页面后重试')
          } else {
            try {
              const res = await handler.call(cloud.auth)
              if (res?.error) {
                setAuthError(res.error.message || '微信登录失败，请重试')
              } else if (res?.data) {
                const clean = new URL(location.href)
                for (const k of ['code', 'state', 'provider']) clean.searchParams.delete(k)
                history.replaceState(null, '', `${clean.pathname}${clean.search}${clean.hash}`)
                if (!cancelled) {
                  try {
                    sessionStorage.removeItem('st_guest')
                  } catch {
                    /* ignore */
                  }
                  setGuest(false)
                  setSession(res.data)
                  setAuthError('')
                }
              }
            } catch (e: any) {
              setAuthError(e?.message || '微信登录失败，请重试')
            }
          }
        }
      }
      try {
        const res = await cloud.auth.getSession()
        if (!cancelled && res?.data) {
          try {
            sessionStorage.removeItem('st_guest')
          } catch {
            /* ignore */
          }
          setGuest(false)
          setSession(res.data)
        }
      } catch {
        /* stay signed out */
      }
      if (!cancelled) setBooting(false)
    }
    boot()
    const unsub = cloud.auth.onAuthStateChange((event, s) => {
      if (cancelled) return
      if (event === 'SIGNED_OUT') {
        setSession(null)
      } else if (s) {
        try {
          sessionStorage.removeItem('st_guest')
        } catch {
          /* ignore */
        }
        setGuest(false)
        setSession(s)
      }
    })
    return () => {
      cancelled = true
      if (typeof unsub === 'function') unsub()
    }
  }, [])

  const isQuiz = route.name === 'practice'
  const activeTab: 'home' | 'banks' | 'materials' | 'profile' | '' =
    route.name === 'home'
      ? 'home'
      : route.name === 'banks' || route.name === 'bank' || (route.name === 'discuss' && !!route.bankId)
        ? 'banks'
        : route.name === 'materials'
          ? 'materials'
          : route.name === 'profile' || route.name === 'profileEdit' || route.name === 'records' || route.name === 'adminLogins'
            ? 'profile'
            : route.name === 'discuss'
              ? 'home'
            : ''

  if (booting) {
    return (
      <div className="splash">
        <Logo size={76} />
        <span className="splash-name">刷题搭子</span>
        <span className="splash-dots" aria-label="加载中">
          <i /><i /><i />
        </span>
      </div>
    )
  }

  if (!session) {
    if (guest) {
      return (
        <>
          <GuestApp
            theme={theme}
            onThemeChange={changeTheme}
            onLogin={leaveGuest}
            eyeActive={theme === 'eye'}
            onToggleEye={toggleEye}
          />
          <div className="toast-layer">
            {toasts.map((t) => (
              <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>
            ))}
          </div>
        </>
      )
    }
    return (
      <>
        <Login
          onSignedIn={(s) => {
            try {
              sessionStorage.removeItem('st_guest')
            } catch {
              /* ignore */
            }
            setGuest(false)
            setSession(s)
          }}
          onGuest={enterGuest}
          initialError={authError}
        />
        <div className="toast-layer">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>
          ))}
        </div>
      </>
    )
  }

  const gateStatus = profileGate && profileGate.userId === session.user.id ? profileGate.status : 'checking'

  if (gateStatus === 'checking') {
    return (
      <div className="splash">
        <Logo size={76} />
        <span className="splash-name">刷题搭子</span>
        <span className="splash-dots" aria-label="加载中">
          <i /><i /><i />
        </span>
      </div>
    )
  }

  if (gateStatus === 'error') {
    return (
      <div className="profile-gate">
        <Logo size={68} />
        <h1>资料没加载出来</h1>
        <p>网络好像不太稳，点一下重新加载。</p>
        <div className="profile-gate-actions">
          <button type="button" className="btn btn-primary" onClick={() => setProfileAttempt((n) => n + 1)}>
            <Icon name="refresh" size={18} />
            重新加载
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              void cloud.auth.signOut().catch(() => {})
              setSession(null)
            }}
          >
            退出登录
          </button>
        </div>
      </div>
    )
  }

  if (gateStatus === 'needs') {
    return (
      <div className="profile-gate-shell">
        <ProfileEdit
          field="nickname"
          required
          session={session}
          navigate={navigate}
          toast={toast}
          onProfileSaved={(p) => {
            setCachedProfile(p)
            setSession((prev) => (prev ? { ...prev, user: { ...prev.user, name: p.display_name } } : prev))
            if (isValidNickname(p.display_name)) {
              setProfileGate({ userId: session.user.id, status: 'ready' })
            }
          }}
        />
        <div className="toast-layer">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind}`}>
              {t.text}
            </div>
          ))}
        </div>
      </div>
    )
  }

  let page: React.ReactNode = null
  if (route.name === 'home')
    page = <Home session={session} navigate={navigate} toast={toast} appearance={appearance} onToggleEye={toggleEye} />
  else if (route.name === 'banks') page = <Banks session={session} navigate={navigate} toast={toast} initialFilter={route.filter} />
  else if (route.name === 'upload') page = <Upload query={route.query} session={session} navigate={navigate} toast={toast} />
  else if (route.name === 'bank') page = <BankDetail bankId={route.id} session={session} navigate={navigate} toast={toast} />
  else if (route.name === 'materials') page = <CourseLibrary toast={toast} />
  else if (route.name === 'profile')
    page = (
      <Profile
        session={session}
        navigate={navigate}
        toast={toast}
        theme={theme}
        onThemeChange={changeTheme}
        onProfileSaved={(p) => {
          setCachedProfile(p)
          setSession((prev) => (prev ? { ...prev, user: { ...prev.user, name: p.display_name } } : prev))
          setProfileGate((prev) =>
            prev && prev.userId === session.user.id
              ? { ...prev, status: isValidNickname(p.display_name) ? 'ready' : 'needs' }
              : prev,
          )
        }}
      />
    )
  else if (route.name === 'records') page = <Records session={session} navigate={navigate} toast={toast} />
  else if (route.name === 'adminLogins') page = <AdminLogins session={session} navigate={navigate} toast={toast} />
  else if (route.name === 'profileEdit')
    page = (
      <ProfileEdit
        field={route.field}
        session={session}
        navigate={navigate}
        toast={toast}
        onProfileSaved={(p) => {
          setCachedProfile(p)
          setSession((prev) => (prev ? { ...prev, user: { ...prev.user, name: p.display_name } } : prev))
          setProfileGate((prev) =>
            prev && prev.userId === session.user.id
              ? { ...prev, status: isValidNickname(p.display_name) ? 'ready' : 'needs' }
              : prev,
          )
        }}
      />
    )
  else if (route.name === 'discuss')
    page = <Discussion bankId={route.bankId} threadId={route.threadId} session={session} navigate={navigate} toast={toast} />
  else if (route.name === 'practice')
    page = (
      <Practice
        key={`${route.id}-${route.query.mode || 'order'}-${route.query.type || ''}-${route.query.t || ''}`}
        bankId={route.id}
        query={route.query}
        session={session}
        navigate={navigate}
        toast={toast}
      />
    )

  const navItems: Array<{ key: 'home' | 'banks' | 'materials' | 'profile'; label: string; icon: IconName; path: string }> = [
    { key: 'home', label: '首页', icon: 'home', path: '/' },
    { key: 'banks', label: '题库', icon: 'library', path: '/banks' },
    { key: 'materials', label: '资料库', icon: 'folder', path: '/materials' },
    { key: 'profile', label: '我的', icon: 'user', path: '/profile' },
  ]

  return (
    <div className="app">
      {!isQuiz ? (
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
                  className={`topnav-link ${activeTab === it.key ? 'active' : ''}`}
                  onClick={() => navigate(it.path)}
                >
                  {it.label}
                </button>
              ))}
            </nav>
            <div className="topbar-right">
              <button
                type="button"
                className={`icon-btn eye-toggle ${theme === 'eye' ? 'active' : ''}`}
                onClick={toggleEye}
                aria-label={theme === 'eye' ? '关闭护眼模式' : '开启护眼模式'}
                aria-pressed={theme === 'eye'}
                title={theme === 'eye' ? '关闭护眼模式' : '护眼模式'}
              >
                <Icon name="eye" size={19} />
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/upload')}>
                <Icon name="plus" size={17} strokeWidth={2.2} />
                新建题库
              </button>
              <button type="button" className="avatar-btn" onClick={() => navigate('/profile')} aria-label="我的">
                {getCachedAvatar() ? (
                  <img src={getCachedAvatar() as string} alt="" className="avatar-img" />
                ) : (
                  displayName(session.user).slice(0, 1)
                )}
              </button>
            </div>
          </div>
        </header>
      ) : null}

      <main>{page}</main>

      {!isQuiz ? (
        <>
          <nav className="tabbar" aria-label="底部导航">
            <button
              type="button"
              className={`tab-item ${activeTab === 'home' ? 'active' : ''}`}
              onClick={() => navigate('/')}
            >
              <span className="tab-icon">
                <Icon name="home" size={24} />
              </span>
              <span>首页</span>
            </button>
            <button
              type="button"
              className={`tab-item ${activeTab === 'banks' ? 'active' : ''}`}
              onClick={() => navigate('/banks')}
            >
              <span className="tab-icon">
                <Icon name="library" size={24} />
              </span>
              <span>题库</span>
            </button>
            <button
              type="button"
              className={`tab-item ${activeTab === 'materials' ? 'active' : ''}`}
              onClick={() => navigate('/materials')}
            >
              <span className="tab-icon">
                <Icon name="folder" size={24} />
              </span>
              <span>资料库</span>
            </button>
            <button
              type="button"
              className={`tab-item ${activeTab === 'profile' ? 'active' : ''}`}
              onClick={() => navigate('/profile')}
            >
              <span className="tab-icon">
                <Icon name="user" size={24} />
              </span>
              <span>我的</span>
            </button>
          </nav>
        </>
      ) : null}

      <div className="toast-layer">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}
