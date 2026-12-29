import { useEffect, useState } from 'react'
import type { CloudSession } from '@tencent-ai/workbuddy-cloud-sdk'
import { cloud } from '../cloud'
import { Logo, Spinner } from '../components/ui'
import { Icon } from '../components/Icons'

interface LoginProps {
  onSignedIn: (session: CloudSession) => void
  onGuest: () => void
  initialError?: string
}

export default function Login({ onSignedIn, onGuest, initialError }: LoginProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [code, setCode] = useState('')
  const [verificationId, setVerificationId] = useState('')
  const [existingEmail, setExistingEmail] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [error, setError] = useState(initialError || '')
  const [busy, setBusy] = useState(false)
  const [wechatBusy, setWechatBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const inWechat = typeof navigator !== 'undefined' && /MicroMessenger/i.test(navigator.userAgent)

  useEffect(() => {
    if (initialError) setError(initialError)
  }, [initialError])

  useEffect(() => {
    if (cooldown <= 0) return
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(t)
  }, [cooldown])

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

  async function wechatLogin() {
    setError('')
    setBusy(true)
    setWechatBusy(true)
    try {
      const res = await cloud.auth.signInWithOAuth({ provider: 'wechat', redirectTo: `${location.origin}/` })
      if (res.error) {
        setError(res.error.message || '微信登录暂时不可用，请稍后再试')
        return
      }
      if (res.data?.url) location.assign(res.data.url)
      else setError('微信登录暂时不可用，请稍后再试')
    } catch (e: any) {
      setError(e?.message || '微信登录暂时不可用，请稍后再试')
    } finally {
      setWechatBusy(false)
      setBusy(false)
    }
  }

  async function sendEmailCode() {
    setError('')
    if (!emailValid) {
      setError('请先填写正确的邮箱地址')
      return
    }
    setBusy(true)
    try {
      const res = await cloud.auth.sendOtp({ email: email.trim() })
      if (res.error || !res.data) {
        setError(res.error?.message || '验证码发送失败，请稍后再试')
        return
      }
      setVerificationId(res.data.verificationId)
      setExistingEmail(res.data.isExistingUser)
      setCooldown(60)
      if (res.data.isExistingUser) setError('这个邮箱已经有账号了，请切回「登录」用密码登录')
    } catch (e: any) {
      setError(e?.message || '验证码发送失败，请稍后再试')
    } finally {
      setBusy(false)
    }
  }

  async function submitPassword() {
    setError('')
    if (!emailValid) {
      setError('请输入正确的邮箱地址')
      return
    }
    if (password.length < 6) {
      setError('密码至少 6 位')
      return
    }
    setBusy(true)
    try {
      if (authMode === 'login') {
        const res = await cloud.auth.signInWithPassword({ email: email.trim(), password })
        if (res.error) {
          setError(res.error.message || '邮箱或密码不正确')
          return
        }
        if (res.data) onSignedIn(res.data)
      } else {
        if (!verificationId || !code.trim()) {
          setError('请先获取邮箱验证码并填写')
          return
        }
        if (existingEmail) {
          setError('这个邮箱已经有账号了，请切回「登录」')
          return
        }
        const res = await cloud.auth.verifyOtp({
          verificationId,
          email: email.trim(),
          token: code.trim(),
          password,
          isExistingUser: existingEmail,
        })
        if (res.error) {
          setError(res.error.message || '验证码不正确或已过期')
          return
        }
        if (res.data) onSignedIn(res.data)
      }
    } catch (e: any) {
      setError(e?.message || '登录失败，请稍后再试')
    } finally {
      setBusy(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      setError('复制失败，请手动复制浏览器地址栏里的链接')
    }
  }

  return (
    <div className="login-page">
      <div className="login-wrap">
        <div className="login-brand">
          <Logo size={78} />
          <h1>刷题搭子</h1>
          <p>上传 PDF / Word 文档，自动整理成能刷的题</p>
        </div>

        <button type="button" className="login-guest-btn" onClick={onGuest}>
          <span className="login-guest-icon"><Icon name="eye" size={19} /></span>
          <span className="login-guest-main">
            <strong>访客进入</strong>
            <small>试刷 12 题，不用登录，记录不保存</small>
          </span>
          <Icon name="chevronRight" size={18} />
        </button>

        <div className="login-divider login-or"><span>或登录 / 注册</span></div>

        <div className="login-card">
          <button type="button" className="login-wechat-btn" onClick={wechatLogin} disabled={busy}>
            {wechatBusy ? <Spinner size={19} color="#fff" /> : <Icon name="wechat" size={23} />}
            {wechatBusy ? '正在跳转…' : '微信登录'}
          </button>

          <div className="login-divider"><span>或使用邮箱</span></div>

          <div className="login-seg segmented" role="tablist" aria-label="账号模式">
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'login'}
              className={`segmented-item ${authMode === 'login' ? 'active' : ''}`}
              onClick={() => { setAuthMode('login'); setError('') }}
            >
              登录
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'register'}
              className={`segmented-item ${authMode === 'register' ? 'active' : ''}`}
              onClick={() => { setAuthMode('register'); setError('') }}
            >
              注册账号
            </button>
          </div>

          <form className="login-form" onSubmit={(e) => { e.preventDefault(); void submitPassword() }}>
            <label className="login-field">
              <span className="login-field-label">邮箱</span>
              <div className="login-input">
                <Icon name="mail" size={19} />
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setVerificationId(''); setExistingEmail(false) }}
                />
              </div>
            </label>

            {authMode === 'register' ? (
              <label className="login-field">
                <span className="login-field-label">邮箱验证码</span>
                <div className="login-input">
                  <Icon name="mail" size={19} />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="6 位验证码"
                    value={code}
                    maxLength={8}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  />
                  <button
                    type="button"
                    className="login-code-btn"
                    disabled={busy || cooldown > 0 || !emailValid}
                    onClick={sendEmailCode}
                  >
                    {cooldown > 0 ? `${cooldown}s` : verificationId ? '重新发送' : '获取验证码'}
                  </button>
                </div>
              </label>
            ) : null}

            <label className="login-field">
              <span className="login-field-label">{authMode === 'register' ? '设置密码（至少 6 位）' : '密码'}</span>
              <div className="login-input">
                <Icon name="lock" size={19} />
                <input
                  type={showPwd ? 'text' : 'password'}
                  autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                  placeholder={authMode === 'login' ? '请输入密码' : '至少 6 位'}
                  value={password}
                  maxLength={64}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="login-eye-btn"
                  aria-label={showPwd ? '隐藏密码' : '显示密码'}
                  onClick={() => setShowPwd((v) => !v)}
                >
                  {showPwd ? '隐藏' : '显示'}
                </button>
              </div>
            </label>

            {error ? (
              <div className="login-error" role="alert">
                <Icon name="alert" size={17} />
                <span>{error}</span>
              </div>
            ) : null}

            <button type="submit" className="login-submit" disabled={busy}>
              {busy && !wechatBusy ? <Spinner size={17} color="#fff" /> : null}
              {busy && !wechatBusy ? '请稍候…' : authMode === 'login' ? '登录' : '注册并登录'}
            </button>
            {authMode === 'register' ? (
              <p className="login-note">注册只需验证一次邮箱，之后直接用邮箱密码登录</p>
            ) : null}
          </form>

          {!inWechat ? (
            <button type="button" className="login-link-btn" onClick={copyLink}>
              <Icon name={copied ? 'check' : 'copy'} size={15} />
              {copied ? '链接已复制，去微信打开' : '复制链接，在微信中打开'}
            </button>
          ) : null}
        </div>

        <div className="login-features">
          <span className="login-feature">
            <Icon name="upload" size={15} />
            PDF / Word 直接传
          </span>
          <span className="login-feature">
            <Icon name="sparkles" size={15} />
            自动整理答案解析
          </span>
          <span className="login-feature">
            <Icon name="chart" size={15} />
            进度长期记录
          </span>
        </div>
      </div>
    </div>
  )
}
