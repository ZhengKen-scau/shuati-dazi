import { useEffect, useRef, useState } from 'react'
import type { PageProps } from '../pageTypes'
import type { AppProfile } from '../lib/profile'
import { getMyProfile, saveMyProfile } from '../lib/db'
import { displayName, isValidNickname } from '../lib/utils'
import { getCachedAvatar, setCachedProfile } from '../lib/profile'
import { Icon } from '../components/Icons'

interface ProfileEditProps extends PageProps {
  field: 'avatar' | 'nickname'
  /** First-login gate: no way to skip and no back button. */
  required?: boolean
  onProfileSaved: (p: AppProfile) => void
}

export default function ProfileEdit({ field, session, navigate, toast, required = false, onProfileSaved }: ProfileEditProps) {
  const [firstTime, setFirstTime] = useState(false)
  const [nickname, setNickname] = useState(() => displayName(session.user))
  const [avatar, setAvatar] = useState<string | null>(() => getCachedAvatar())
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const [cropScale, setCropScale] = useState(1)
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 })
  const [cropBusy, setCropBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    getMyProfile()
      .then((p) => {
        if (cancelled) return
        if (p?.avatar_url) setAvatar(p.avatar_url)
        if (!p || !isValidNickname(p.display_name)) {
          setFirstTime(true)
          setNickname('')
          return
        }
        setNickname(p.display_name)
      })
      .catch(() => {
        /* use session values */
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function onAvatarFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(reader.error || new Error('读取失败'))
        reader.readAsDataURL(file)
      })
      setCropSrc(dataUrl)
      setCropScale(1)
      setCropOffset({ x: 0, y: 0 })
      setError('')
    } catch {
      setError('图片读取失败，请换一张照片')
    }
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY, ox: cropOffset.x, oy: cropOffset.y }
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current
    if (!d) return
    const limit = 140 * cropScale + 30
    setCropOffset({
      x: Math.max(-limit, Math.min(limit, d.ox + (e.clientX - d.x))),
      y: Math.max(-limit, Math.min(limit, d.oy + (e.clientY - d.y))),
    })
  }

  async function applyCrop() {
    if (!cropSrc) return
    setCropBusy(true)
    try {
      const img = new Image()
      img.src = cropSrc
      await img.decode()
      const side = 280
      const k = 320 / side
      const base = side / Math.max(img.width, img.height)
      const w = img.width * base * cropScale * k
      const h = img.height * base * cropScale * k
      const x = 160 - w / 2 + cropOffset.x * k
      const y = 160 - h / 2 + cropOffset.y * k
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 320
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('canvas unavailable')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, 320, 320)
      ctx.drawImage(img, x, y, w, h)
      setAvatar(canvas.toDataURL('image/jpeg', 0.85))
      setCropSrc(null)
      setError('')
    } catch {
      setError('图片处理失败，请再试一次')
    } finally {
      setCropBusy(false)
    }
  }

  async function save() {
    const nameValue = nickname.trim()
    if (!nameValue) {
      setError('先给自己起个昵称')
      return
    }
    if (nameValue.length > 20) {
      setError('昵称最多 20 个字')
      return
    }
    if (!isValidNickname(nameValue)) {
      setError('这是系统默认的称呼，换一个自己的昵称吧')
      return
    }
    const emailLocal = (session.user.email || '').split('@')[0].trim()
    if (firstTime && emailLocal && nameValue.toLowerCase() === emailLocal.toLowerCase()) {
      setError('别用邮箱前缀当名字，自己起一个昵称吧')
      return
    }
    setSaving(true)
    setError('')
    try {
      const row = await saveMyProfile(nameValue.slice(0, 20), avatar)
      const profile: AppProfile = { display_name: row.display_name, avatar_url: row.avatar_url }
      setCachedProfile(profile)
      onProfileSaved(profile)
      toast(onboarding ? '昵称设好了，开始刷题吧' : field === 'avatar' ? '头像已更新' : '昵称已更新', 'success')
      navigate(onboarding ? '/' : '/profile')
    } catch (e: any) {
      setError(e?.message || '保存失败，请稍后再试')
    } finally {
      setSaving(false)
    }
  }

  const isAvatar = field === 'avatar'
  const onboarding = required || firstTime

  return (
    <div className="page profile-edit-page">
      <div className="container narrow page-enter">
        {required ? null : (
          <button type="button" className="back-btn" onClick={() => navigate('/profile')}>
            <Icon name="chevronLeft" size={20} />
            我的
          </button>
        )}

        <div className="title-row">
          <div>
            <h1 className="large-title">{onboarding ? '先取个昵称' : isAvatar ? '修改头像' : '修改昵称'}</h1>
            <p className="large-sub">
              {required
                ? '设好昵称才能继续用，同学会在留言和排行榜里看到这个名字'
                : onboarding
                  ? '同学会在留言里看到这个名字，头像以后再改也行'
                  : isAvatar
                    ? '选一张照片，调整好再保存'
                    : '最多 20 个字'}
            </p>
          </div>
        </div>

        {isAvatar ? (
          <div className="avatar-edit-card card">
            <div className="big-avatar">
              {avatar ? <img src={avatar} alt="当前头像" /> : nickname.slice(0, 1) || '我'}
            </div>
            <div className="avatar-edit-actions">
              <label className="btn btn-primary">
                <Icon name="upload" size={17} />
                选择照片
                <input type="file" accept="image/*" hidden onChange={onAvatarFile} />
              </label>
              <button type="button" className="btn btn-secondary" onClick={() => setAvatar(null)}>
                移除照片
              </button>
            </div>
            <p className="hint">选好后可以拖动、放大缩小，旁边能实时预览效果</p>
          </div>
        ) : (
          <div className="card nickname-edit-card">
            <input
              className="nickname-input"
              type="text"
              value={nickname}
              maxLength={20}
              autoFocus
              placeholder="给自己起个名字"
              onChange={(e) => { setNickname(e.target.value); setError('') }}
            />
            <span className="hint">{nickname.length}/20</span>
          </div>
        )}

        {error ? (
          <div className="form-error" role="alert">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </div>
        ) : null}

        <button type="button" className="btn btn-primary btn-block save-profile-btn" disabled={saving} onClick={save}>
          {saving ? '保存中…' : '保存'}
        </button>
      </div>

      {cropSrc ? (
        <div className="modal-backdrop" onClick={() => !cropBusy && setCropSrc(null)}>
          <div className="alert crop-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="crop-head">
              <h3>调整照片</h3>
              <button type="button" className="icon-btn" aria-label="关闭" onClick={() => setCropSrc(null)}>
                <Icon name="close" size={20} />
              </button>
            </div>
            <div className="crop-body">
              <div
                className="crop-stage"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => { dragRef.current = null }}
                onPointerCancel={() => { dragRef.current = null }}
              >
                <img
                  src={cropSrc}
                  alt="拖动调整头像"
                  style={{ transform: `translate(calc(-50% + ${cropOffset.x}px), calc(-50% + ${cropOffset.y}px)) scale(${cropScale})` }}
                  draggable={false}
                />
              </div>
              <div className="crop-preview-row">
                <div className="crop-preview">
                  <img
                    src={cropSrc}
                    alt="头像预览"
                    style={{ transform: `translate(calc(-50% + ${cropOffset.x * 0.257}px), calc(-50% + ${cropOffset.y * 0.257}px)) scale(${cropScale})` }}
                    draggable={false}
                  />
                </div>
                <span>左边拖动照片，下面放大缩小，这里就是最终头像的样子</span>
              </div>
              <div className="crop-zoom">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCropScale((v) => Math.max(1, +(v - 0.15).toFixed(2)))}>−</button>
                <input type="range" min="1" max="3" step="0.05" value={cropScale} aria-label="缩放头像" onChange={(e) => setCropScale(Number(e.target.value))} />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCropScale((v) => Math.min(3, +(v + 0.15).toFixed(2)))}>＋</button>
              </div>
            </div>
            <div className="alert-actions">
              <button type="button" className="alert-btn" disabled={cropBusy} onClick={() => setCropSrc(null)}>取消</button>
              <button type="button" className="alert-btn primary" disabled={cropBusy} onClick={applyCrop}>
                {cropBusy ? '处理中…' : '用这张'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
