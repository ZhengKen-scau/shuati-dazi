import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type DragEvent } from 'react'
import type { MaterialRow } from '../types'
import type { PageProps } from '../pageTypes'
import { cloud } from '../cloud'
import {
  createMaterial,
  dbMessage,
  deleteMaterial,
  incrementMaterialDownload,
  listAdmins,
  listMaterials,
} from '../lib/db'
import { formatDateTime, publicName } from '../lib/utils'
import { ConfirmDialog, EmptyState, Skeleton, Spinner } from '../components/ui'
import { Icon } from '../components/Icons'

const CATEGORIES = ['试卷真题', '复习提纲', '笔记总结', '电子教材', '其他'] as const
type Category = (typeof CATEGORIES)[number]
type LibFilter = '全部' | '我的上传' | Category

const ALLOWED_EXTS = [
  'pdf',
  'doc',
  'docx',
  'ppt',
  'pptx',
  'xls',
  'xlsx',
  'txt',
  'md',
  'csv',
  'epub',
  'zip',
  'rar',
  '7z',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'heic',
  'gif',
  'svg',
]

const PREVIEW_EXTS = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'txt', 'md'])
const MAX_FILE_BYTES = 50 * 1024 * 1024
const ACCEPT_ATTR = ALLOWED_EXTS.map((e) => `.${e}`).join(',')

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  epub: 'application/epub+zip',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  heic: 'image/heic',
  gif: 'image/gif',
  svg: 'image/svg+xml',
}

function getExt(name: string): string {
  const idx = name.lastIndexOf('.')
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : ''
}

function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim() || name.trim()
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  const mb = bytes / (1024 * 1024)
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`
}

function fileKind(ext?: string | null): { label: string; color: string } {
  switch ((ext || '').toLowerCase()) {
    case 'pdf':
      return { label: 'PDF', color: 'var(--red)' }
    case 'doc':
    case 'docx':
      return { label: 'DOC', color: 'var(--blue)' }
    case 'ppt':
    case 'pptx':
      return { label: 'PPT', color: 'var(--orange)' }
    case 'xls':
    case 'xlsx':
    case 'csv':
      return { label: 'XLS', color: 'var(--green)' }
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'webp':
    case 'heic':
    case 'gif':
    case 'svg':
      return { label: 'IMG', color: 'var(--purple)' }
    case 'zip':
    case 'rar':
    case '7z':
      return { label: 'ZIP', color: 'var(--brown)' }
    case 'txt':
    case 'md':
      return { label: 'TXT', color: 'var(--teal)' }
    case 'epub':
      return { label: 'EPUB', color: 'var(--indigo)' }
    default:
      return { label: 'FILE', color: 'var(--gray)' }
  }
}

function guessCategory(name: string): Category {
  if (/真题|试卷|期末|期中|答案|[AB]卷/i.test(name)) return '试卷真题'
  if (/提纲|大纲|重点|复习|考点/.test(name)) return '复习提纲'
  if (/教材|课本|电子书|讲义/.test(name)) return '电子教材'
  if (/笔记|总结|知识点/.test(name)) return '笔记总结'
  return '其他'
}

function iconStyle(ext?: string | null): CSSProperties {
  return { '--mat-tint': fileKind(ext).color } as CSSProperties
}

function downloadName(m: MaterialRow): string {
  const name = (m.file_name || m.title || '资料').trim()
  const ext = (m.file_ext || '').toLowerCase()
  if (ext && !name.toLowerCase().endsWith(`.${ext}`)) return `${name}.${ext}`
  return name
}

function isPreviewable(m: MaterialRow): boolean {
  return PREVIEW_EXTS.has((m.file_ext || '').toLowerCase())
}

function uploadErrorText(err: any): string {
  const raw = String(err?.message || err?.error_description || err || '')
  if (/413|too large|payload|size/i.test(raw)) return '文件比较大，上传没有成功，可以压缩一下再试'
  if (/quota|space|storage|bucket/i.test(raw)) return '资料库空间暂时不可用，稍后再试'
  if (/network|fetch|Failed to/i.test(raw)) return '网络好像断了，检查网络后再试一次'
  return raw && raw.length <= 70 ? raw : '上传没有成功，请稍后重试'
}

/* ---------------- Upload sheet ---------------- */

function MaterialUploadSheet({
  open,
  ownerId,
  ownerName,
  toast,
  onClose,
  onUploaded,
}: {
  open: boolean
  ownerId: string
  ownerName: string
  toast: PageProps['toast']
  onClose: () => void
  onUploaded: (row: MaterialRow) => void
}) {
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [category, setCategory] = useState<Category>('其他')
  const [description, setDescription] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    setTitle('')
    setSubject('')
    setCategory('其他')
    setDescription('')
    setFile(null)
    setDragging(false)
    setBusy(false)
    setError('')
  }, [open])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [open, busy, onClose])

  if (!open) return null

  function acceptFile(next: File | null | undefined) {
    if (!next) return
    const ext = getExt(next.name)
    if (!ALLOWED_EXTS.includes(ext)) {
      setError('暂不支持这种文件，可以上传 PDF、Word、PPT、Excel、图片或压缩包')
      return
    }
    if (next.size > MAX_FILE_BYTES) {
      setError(`文件有 ${formatFileSize(next.size)}，单个资料请控制在 50MB 以内`)
      return
    }
    if (next.size <= 0) {
      setError('这个文件好像是空的，换一个试试')
      return
    }
    setError('')
    setFile(next)
    setTitle((prev) => (prev.trim() ? prev : baseName(next.name).slice(0, 80)))
    setCategory((prev) => (prev === '其他' ? guessCategory(next.name) : prev))
  }

  function onInputChange(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0]
    acceptFile(picked)
    e.target.value = ''
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
    if (busy) return
    acceptFile(e.dataTransfer.files?.[0])
  }

  async function submit() {
    if (busy) return
    const finalTitle = title.trim()
    if (!finalTitle) {
      setError('给这份资料起个名字吧')
      return
    }
    if (finalTitle.length > 80) {
      setError('资料名称有点长，控制在 80 个字以内')
      return
    }
    if (!file) {
      setError('还没有选文件')
      return
    }
    if (description.trim().length > 500) {
      setError('简介控制在 500 个字以内就好')
      return
    }
    if (subject.trim().length > 40) {
      setError('学科名称短一点，40 个字以内')
      return
    }
    setBusy(true)
    setError('')
    const ext = getExt(file.name) || 'bin'
    let uploadedPath = ''
    try {
      const stem =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      uploadedPath = cloud.storage.sharedPath(ownerId, `materials/${stem}.${ext}`)
      const up = await cloud.storage.upload(uploadedPath, file, {
        contentType: file.type || MIME_BY_EXT[ext] || 'application/octet-stream',
        cacheControl: '3600',
        upsert: false,
        metadata: { originalName: file.name },
      })
      if (up.error) throw up.error
      const row = await createMaterial({
        uploaderName: ownerName || null,
        title: finalTitle,
        description: description.trim() || null,
        category,
        subject: subject.trim() || null,
        filePath: uploadedPath,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || MIME_BY_EXT[ext] || null,
        fileExt: ext,
      })
      onUploaded(row)
      toast('资料上传好了，同学们都能下载', 'success')
      onClose()
    } catch (e: any) {
      if (uploadedPath) void cloud.storage.remove([uploadedPath]).catch(() => {})
      const text = uploadErrorText(e)
      setError(text)
      toast(text, 'error')
    } finally {
      setBusy(false)
    }
  }

  const kind = file ? fileKind(getExt(file.name)) : null

  return (
    <div
      className="mat-sheet-backdrop"
      role="presentation"
      onClick={() => {
        if (!busy) onClose()
      }}
    >
      <div
        className="mat-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="上传资料"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mat-sheet-head">
          <div>
            <h2>上传资料</h2>
            <p>所有登录的同学都能看到并下载</p>
          </div>
          <button type="button" className="mat-sheet-close" aria-label="关闭" disabled={busy} onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="mat-sheet-body">
          <input
            ref={inputRef}
            type="file"
            className="mat-file-input"
            accept={ACCEPT_ATTR}
            onChange={onInputChange}
            tabIndex={-1}
            aria-hidden="true"
          />
          <div
            className={`mat-drop ${dragging ? 'dragging' : ''} ${file ? 'has-file' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={file ? '更换文件' : '选择要上传的文件'}
            onClick={() => {
              if (!busy) inputRef.current?.click()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                if (!busy) inputRef.current?.click()
              }
            }}
            onDragOver={(e) => {
              e.preventDefault()
              if (!busy) setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            {file && kind ? (
              <>
                <span className="mat-file-icon" style={iconStyle(getExt(file.name))}>
                  {kind.label}
                </span>
                <span className="mat-drop-main">
                  <strong>{file.name}</strong>
                  <span>{formatFileSize(file.size)} · 点一下可以换一个</span>
                </span>
                <button
                  type="button"
                  className="mat-file-remove"
                  aria-label="移除选中的文件"
                  onClick={(e) => {
                    e.stopPropagation()
                    setFile(null)
                    setError('')
                  }}
                >
                  <Icon name="close" size={14} />
                </button>
              </>
            ) : (
              <>
                <span className="mat-drop-plus">
                  <Icon name="upload" size={22} />
                </span>
                <span className="mat-drop-main">
                  <strong>{dragging ? '松手就行' : '选择文件'}</strong>
                  <span>点击选择，或把文件拖到这里 · 最大 50MB</span>
                </span>
              </>
            )}
          </div>

          <label className="mat-field">
            <span className="mat-field-label">资料名称</span>
            <input
              className="mat-input"
              type="text"
              maxLength={80}
              placeholder="比如：大地测量学 2022-2023 真题"
              value={title}
              disabled={busy}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>

          <div className="mat-field">
            <span className="mat-field-label">分类</span>
            <div className="mat-cat-pick" role="group" aria-label="资料分类">
              {CATEGORIES.map((c) => (
                <button
                  type="button"
                  key={c}
                  className={`mat-chip ${category === c ? 'active' : ''}`}
                  aria-pressed={category === c}
                  disabled={busy}
                  onClick={() => setCategory(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <label className="mat-field">
            <span className="mat-field-label">所属学科（选填）</span>
            <input
              className="mat-input"
              type="text"
              maxLength={40}
              placeholder="比如：大地测量学、高等数学"
              value={subject}
              disabled={busy}
              onChange={(e) => setSubject(e.target.value)}
            />
          </label>

          <label className="mat-field">
            <span className="mat-field-label">资料简介（选填）</span>
            <textarea
              className="mat-textarea"
              rows={3}
              maxLength={500}
              placeholder="简单说说里面有什么，方便同学判断要不要下载"
              value={description}
              disabled={busy}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>

          {error ? (
            <div className="mat-form-error" role="alert">
              <Icon name="alert" size={15} />
              <span>{error}</span>
            </div>
          ) : null}
        </div>

        <div className="mat-sheet-foot">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn-primary mat-submit-btn" disabled={busy} onClick={submit}>
            {busy ? (
              <>
                <Spinner size={16} color="currentColor" />
                上传中…
              </>
            ) : (
              <>
                <Icon name="upload" size={17} />
                上传并共享
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------------- Materials page ---------------- */

export default function Materials({ session, toast }: PageProps) {
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<MaterialRow[]>([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<LibFilter>('全部')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [detail, setDetail] = useState<MaterialRow | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<MaterialRow | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [previewId, setPreviewId] = useState<number | null>(null)

  const ownerName = useMemo(() => publicName(session.user), [session.user])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [rows, adminRows] = await Promise.all([
        listMaterials(),
        listAdmins().catch(() => []),
      ])
      setItems(rows)
      setIsAdmin(adminRows.some((a) => a.owner_id === session.user.id))
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setLoading(false)
    }
  }, [session.user.id, toast])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!detail) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetail(null)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [detail])

  const myCount = useMemo(() => items.filter((m) => m.owner_id === session.user.id).length, [items, session.user.id])

  const counts = useMemo(() => {
    const m: Record<string, number> = { 全部: items.length, 我的上传: myCount }
    for (const c of CATEGORIES) m[c] = 0
    for (const it of items) m[it.category] = (m[it.category] || 0) + 1
    return m
  }, [items, myCount])

  const visible = useMemo(() => {
    let base = items
    if (filter === '我的上传') base = base.filter((m) => m.owner_id === session.user.id)
    else if (filter !== '全部') base = base.filter((m) => m.category === filter)
    const q = query.trim().toLowerCase()
    if (!q) return base
    return base.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.subject || '').toLowerCase().includes(q) ||
        (m.uploader_name || '').toLowerCase().includes(q) ||
        (m.file_name || '').toLowerCase().includes(q),
    )
  }, [items, filter, query, session.user.id])

  const hasActiveFilter = filter !== '全部' || query.trim().length > 0

  function resetFilters() {
    setFilter('全部')
    setQuery('')
  }

  function handleUploaded(row: MaterialRow) {
    setItems((prev) => [row, ...prev])
    setFilter('全部')
    setQuery('')
  }

  async function downloadMaterial(m: MaterialRow) {
    if (downloadingId !== null) return
    setDownloadingId(m.id)
    try {
      const res = await cloud.storage.download(m.file_path)
      if (res.error) throw res.error
      const blob = res.data as Blob
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = downloadName(m)
      a.rel = 'noopener'
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 6000)
      try {
        const n = await incrementMaterialDownload(m.id)
        setItems((prev) => prev.map((x) => (x.id === m.id ? { ...x, download_count: n || x.download_count + 1 } : x)))
        setDetail((prev) => (prev && prev.id === m.id ? { ...prev, download_count: n || prev.download_count + 1 } : prev))
      } catch {
        /* download counter is best-effort */
      }
      toast('开始下载了', 'success')
    } catch (e: any) {
      const raw = String(e?.message || '')
      toast(/network|fetch|Failed to/i.test(raw) ? '网络好像断了，下载没开始' : '下载没有成功，稍后再试', 'error')
    } finally {
      setDownloadingId(null)
    }
  }

  async function previewMaterial(m: MaterialRow) {
    if (previewId !== null) return
    setPreviewId(m.id)
    try {
      const res = await cloud.storage.createSignedUrl(m.file_path, 600)
      if (res.error) throw res.error
      const a = document.createElement('a')
      a.href = res.data.signedUrl
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      a.remove()
    } catch {
      toast('预览没打开，可以先下载再看', 'error')
    } finally {
      setPreviewId(null)
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    const target = deleteTarget
    try {
      const removed = await deleteMaterial(target.id)
      if (!removed) {
        toast('没有删掉，可能已经被删了或者没有权限', 'error')
        return
      }
      void cloud.storage.remove([target.file_path]).catch(() => {})
      setItems((prev) => prev.filter((x) => x.id !== target.id))
      setDetail((prev) => (prev && prev.id === target.id ? null : prev))
      setDeleteTarget(null)
      toast('资料已删除', 'success')
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setDeleting(false)
    }
  }

  const detailKind = detail ? fileKind(detail.file_ext) : null
  const canDeleteDetail = !!detail && (detail.owner_id === session.user.id || isAdmin)

  return (
    <div className="page materials-page">
      <div className="container page-enter">
        <div className="title-row mat-title-row">
          <div>
            <h1 className="large-title">资料库</h1>
            <p className="large-sub">
              {items.length
                ? `共 ${items.length} 份资料${myCount ? ` · 我上传了 ${myCount} 份` : ''}`
                : '课件、真题、笔记，放在这里大家一起用'}
            </p>
          </div>
          <button type="button" className="btn btn-primary mat-upload-top" onClick={() => setUploadOpen(true)}>
            <Icon name="plus" size={17} strokeWidth={2.2} />
            上传资料
          </button>
        </div>

        <div className="mat-toolbar">
          <div className="search-box mat-search">
            <Icon name="search" size={18} />
            <input
              type="search"
              placeholder="搜索资料名称、学科或上传人"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="搜索资料"
            />
            {query ? (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清空搜索">
                <Icon name="close" size={14} />
              </button>
            ) : null}
          </div>

          <div className="mat-chips" role="tablist" aria-label="资料分类筛选">
            {(['全部', '我的上传', ...CATEGORIES] as LibFilter[]).map((c) => (
              <button
                type="button"
                key={c}
                role="tab"
                aria-selected={filter === c}
                className={`mat-chip ${filter === c ? 'active' : ''}`}
                onClick={() => setFilter(c)}
              >
                {c}
                <span className="mat-chip-count">{counts[c] ?? 0}</span>
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="mat-grid">
            {[0, 1, 2, 3].map((i) => (
              <div className="mat-card card" key={i}>
                <Skeleton height={52} width={52} radius={15} />
                <div className="mat-card-main">
                  <Skeleton height={17} width="76%" />
                  <Skeleton height={13} width="48%" />
                  <Skeleton height={12} width="62%" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon="folder"
            title="资料库还是空的"
            text="把课件、真题、笔记或者电子教材传上来，同学们登录后就能在这里找到并下载"
          >
            <button type="button" className="btn btn-primary" onClick={() => setUploadOpen(true)}>
              <Icon name="upload" size={18} />
              上传第一份资料
            </button>
          </EmptyState>
        ) : visible.length === 0 ? (
          <EmptyState
            icon="search"
            title={filter === '我的上传' && !query.trim() ? '你还没有上传过资料' : '没找到相关资料'}
            text={
              query.trim()
                ? '换个关键词，或者切到「全部」看看'
                : filter === '我的上传'
                  ? '上传一份，之后也好管理'
                  : '这个分类下暂时还没有资料'
            }
          >
            {filter === '我的上传' && !query.trim() ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setUploadOpen(true)}>
                <Icon name="upload" size={16} />
                上传资料
              </button>
            ) : (
              <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
                清除筛选
              </button>
            )}
          </EmptyState>
        ) : (
          <div className="mat-grid">
            {visible.map((m) => {
              const kind = fileKind(m.file_ext)
              return (
                <div
                  key={m.id}
                  className="mat-card card"
                  role="button"
                  tabIndex={0}
                  aria-label={`查看资料：${m.title}`}
                  onClick={() => setDetail(m)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setDetail(m)
                    }
                  }}
                >
                  <span className="mat-file-icon" style={iconStyle(m.file_ext)}>
                    {kind.label}
                  </span>
                  <div className="mat-card-main">
                    <h3>{m.title}</h3>
                    <div className="mat-card-tags">
                      <span className="mat-tag">{m.category}</span>
                      {m.subject ? <span className="mat-tag subtle">{m.subject}</span> : null}
                    </div>
                    <p className="mat-card-meta">
                      <span>
                        {formatFileSize(m.file_size)} · {m.uploader_name || '同学'}
                      </span>
                      <span>
                        {formatDateTime(m.created_at)}
                        {m.download_count > 0 ? ` · ${m.download_count} 次下载` : ''}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    className="mat-card-download"
                    aria-label={`下载 ${m.title}`}
                    disabled={downloadingId === m.id}
                    onClick={(e) => {
                      e.stopPropagation()
                      void downloadMaterial(m)
                    }}
                  >
                    {downloadingId === m.id ? (
                      <Spinner size={17} color="currentColor" />
                    ) : (
                      <Icon name="download" size={18} />
                    )}
                  </button>
                </div>
              )
            })}
          </div>
        )}

        {!loading && items.length > 0 ? (
          <p className="center-hint subtle mat-footer-note">
            上传的资料所有登录的同学都能下载 · 自己上传或管理员可以删除
          </p>
        ) : null}
      </div>

      <MaterialUploadSheet
        open={uploadOpen}
        ownerId={session.user.id}
        ownerName={ownerName}
        toast={toast}
        onClose={() => setUploadOpen(false)}
        onUploaded={handleUploaded}
      />

      {detail && detailKind ? (
        <div className="mat-sheet-backdrop" role="presentation" onClick={() => setDetail(null)}>
          <div
            className="mat-sheet mat-detail-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={`资料详情：${detail.title}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mat-sheet-head">
              <div>
                <h2>资料详情</h2>
                <p>
                  {detail.category}
                  {detail.subject ? ` · ${detail.subject}` : ''}
                </p>
              </div>
              <button type="button" className="mat-sheet-close" aria-label="关闭" onClick={() => setDetail(null)}>
                <Icon name="close" size={16} />
              </button>
            </div>

            <div className="mat-sheet-body">
              <div className="mat-detail-hero">
                <span className="mat-file-icon xl" style={iconStyle(detail.file_ext)}>
                  {detailKind.label}
                </span>
                <div className="mat-detail-title">
                  <h3>{detail.title}</h3>
                  <div className="mat-card-tags">
                    <span className="mat-tag">{detail.category}</span>
                    {detail.subject ? <span className="mat-tag subtle">{detail.subject}</span> : null}
                  </div>
                </div>
              </div>

              <div className="mat-detail-stats">
                <div>
                  <span>文件大小</span>
                  <strong>{formatFileSize(detail.file_size)}</strong>
                </div>
                <div>
                  <span>下载次数</span>
                  <strong>{detail.download_count}</strong>
                </div>
                <div>
                  <span>上传时间</span>
                  <strong>{formatDateTime(detail.created_at)}</strong>
                </div>
                <div>
                  <span>上传人</span>
                  <strong>{detail.uploader_name || '同学'}</strong>
                </div>
              </div>

              <div className="mat-detail-block">
                <span>资料简介</span>
                <p>{detail.description?.trim() || '上传人没有写简介'}</p>
              </div>

              <div className="mat-detail-file">
                <Icon name="file" size={16} />
                <span>{detail.file_name}</span>
              </div>
            </div>

            <div className="mat-detail-actions">
              <button
                type="button"
                className="btn btn-primary mat-download-primary"
                disabled={downloadingId === detail.id}
                onClick={() => void downloadMaterial(detail)}
              >
                {downloadingId === detail.id ? (
                  <>
                    <Spinner size={16} color="currentColor" />
                    正在准备下载…
                  </>
                ) : (
                  <>
                    <Icon name="download" size={18} />
                    下载文件
                  </>
                )}
              </button>
              {isPreviewable(detail) ? (
                <button
                  type="button"
                  className="btn btn-secondary mat-preview-btn"
                  disabled={previewId === detail.id}
                  onClick={() => void previewMaterial(detail)}
                >
                  {previewId === detail.id ? (
                    '正在打开…'
                  ) : (
                    <>
                      <Icon name="eye" size={17} />
                      在线预览
                    </>
                  )}
                </button>
              ) : null}
              {canDeleteDetail ? (
                <button
                  type="button"
                  className="mat-delete-link"
                  onClick={() => {
                    setDeleteTarget(detail)
                    setDetail(null)
                  }}
                >
                  <Icon name="trash" size={15} />
                  删除这份资料
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={!!deleteTarget}
        title="删除这份资料？"
        message={
          deleteTarget
            ? `「${deleteTarget.title}」删掉后同学们就看不到了，文件也一起移除，没法恢复。`
            : ''
        }
        confirmText="删除"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}
