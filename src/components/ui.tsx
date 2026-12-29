import { useState, type MouseEvent, type ReactNode } from 'react'
import type { Question, QuestionType } from '../types'
import { answerText, subjectColor, subjectGlyph, TYPE_COLOR, TYPE_LABEL } from '../lib/utils'
import { Icon, type IconName } from './Icons'
import { splitReadableLines } from './MathText'

export function Logo({ size = 44 }: { size?: number }) {
  return (
    <img
      className="logo-img"
      src="/icon.svg"
      width={size}
      height={size}
      alt="刷题搭子"
      draggable={false}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.29) }}
    />
  )
}

export function Spinner({ size = 22, color }: { size?: number; color?: string }) {
  return (
    <span
      className="spinner"
      style={{ width: size, height: size, borderTopColor: color ?? 'currentColor' }}
      aria-label="加载中"
    />
  )
}

export function TypeChip({ type }: { type: QuestionType }) {
  const color = TYPE_COLOR[type]
  return (
    <span className="type-chip" style={{ color, background: `color-mix(in srgb, ${color} 12%, transparent)` }}>
      {TYPE_LABEL[type]}
    </span>
  )
}

export function BankBadge({
  subject,
  title,
  size = 48,
  radius,
}: {
  subject?: string | null
  title: string
  size?: number
  radius?: number
}) {
  const color = subjectColor(`${subject || ''} ${title}`)
  return (
    <span
      className="bank-badge"
      style={{
        width: size,
        height: size,
        borderRadius: radius ?? Math.round(size * 0.28),
        fontSize: Math.round(size * 0.42),
        background: `color-mix(in srgb, ${color} 14%, var(--bg-elev))`,
        color,
      }}
    >
      {subjectGlyph(subject, title)}
    </span>
  )
}

export function Ring({
  value,
  size = 64,
  stroke = 7,
  color = 'var(--blue)',
  track = 'var(--fill)',
  children,
}: {
  value: number // 0..1
  size?: number
  stroke?: number
  color?: string
  track?: string
  children?: ReactNode
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const clamped = Math.max(0, Math.min(1, value))
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * clamped} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dasharray 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="ring-content">{children}</div>
    </div>
  )
}

export function IconBadge({
  name,
  color = 'var(--blue)',
  size = 40,
  iconSize,
}: {
  name: IconName
  color?: string
  size?: number
  iconSize?: number
}) {
  return (
    <span
      className="icon-badge"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.3),
        background: `color-mix(in srgb, ${color} 13%, transparent)`,
        color,
      }}
    >
      <Icon name={name} size={iconSize ?? Math.round(size * 0.52)} strokeWidth={1.9} />
    </span>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmText = '确认',
  cancelText = '取消',
  danger = false,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean
  title: string
  message?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  if (!open) return null
  return (
    <div className="modal-backdrop" onClick={() => !busy && onCancel()}>
      <div className="alert" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="alert-body">
          <h3>{title}</h3>
          {message ? <p>{message}</p> : null}
        </div>
        <div className="alert-actions">
          <button type="button" className="alert-btn" onClick={onCancel} disabled={busy}>
            {cancelText}
          </button>
          <button
            type="button"
            className={`alert-btn ${danger ? 'danger' : 'primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? '处理中…' : confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}

export function EmptyState({
  icon = 'book',
  title,
  text,
  children,
}: {
  icon?: IconName
  title: string
  text?: string
  children?: ReactNode
}) {
  return (
    <div className="empty-state">
      <IconBadge name={icon} size={60} color="var(--blue)" />
      <h3>{title}</h3>
      {text ? <p>{text}</p> : null}
      {children ? <div className="empty-actions">{children}</div> : null}
    </div>
  )
}

export function Skeleton({ height = 16, width = '100%', radius = 8 }: { height?: number; width?: number | string; radius?: number }) {
  return <span className="skeleton" style={{ height, width, borderRadius: radius }} />
}

/** Resolve a question's figure URL. Tolerates legacy keys that store the full path or URL. */
export function resolveQuestionImage(
  images?: Record<string, string> | null,
  imageKey?: string | null,
): string | null {
  if (!imageKey) return null
  if (images && images[imageKey]) return images[imageKey]
  if (images) {
    const hit = Object.values(images).find((v) => v === imageKey)
    if (hit) return hit
  }
  if (/^(https?:)?\//.test(imageKey)) return imageKey
  return null
}

export function QuestionImage({
  images,
  imageKey,
}: {
  images?: Record<string, string> | null
  imageKey?: string | null
}) {
  const src = resolveQuestionImage(images, imageKey)
  if (!src) return null
  return (
    <span className="q-image-wrap">
      <img className="q-image" src={src} alt="题目配图" loading="lazy" />
    </span>
  )
}

/** Plain-text version of a question (stem, figure link, options, answer, explanation) for pasting into an AI chat. */
export function questionToCopyText(q: Question, images?: Record<string, string> | null): string {
  const lines: string[] = [`${q.is_hot ? '【高频题】' : ''}【题目】${q.stem || ''}`]
  const img = resolveQuestionImage(images, q.image_key)
  if (img) {
    const shareCode = new URLSearchParams(location.search).get('sharecode')
    const base = /^https?:/i.test(img) ? img : `${location.origin}${img.startsWith('/') ? '' : '/'}${img}`
    const url = !/^https?:/i.test(img) && shareCode ? `${base}?sharecode=${encodeURIComponent(shareCode)}` : base
    lines.push(`（配图：${url}）`)
  }
  if (q.options?.length) {
    for (const o of q.options) {
      const key = q.type === 'judge' ? (o.key === 'T' ? '对' : '错') : o.key
      lines.push(`${key}. ${o.text}`)
    }
  }
  lines.push('', `【答案】${splitReadableLines(answerText(q)).join('\n')}`)
  if (q.explanation?.trim()) lines.push(`【解析】${splitReadableLines(q.explanation).join('\n')}`)
  return lines.join('\n')
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through to legacy path */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '-9999px'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function CopyQuestionButton({
  q,
  images,
  toast,
  className,
}: {
  q: Question
  images?: Record<string, string> | null
  toast?: (text: string, kind?: 'info' | 'success' | 'error') => void
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const onCopy = async (e: MouseEvent) => {
    e.stopPropagation()
    const ok = await writeClipboard(questionToCopyText(q, images))
    if (!ok) {
      toast?.('复制没成功，可以长按题目手动复制', 'error')
      return
    }
    setCopied(true)
    toast?.('题目已复制，可以直接发给 AI', 'success')
    window.setTimeout(() => setCopied(false), 1600)
  }
  return (
    <button
      type="button"
      className={`copy-q-btn ${copied ? 'done' : ''} ${className ?? ''}`}
      aria-label="复制这道题的完整内容"
      title="复制题目、答案和解析"
      onClick={onCopy}
    >
      <Icon name={copied ? 'check' : 'copy'} size={14} />
      <span>{copied ? '已复制' : '复制'}</span>
    </button>
  )
}
