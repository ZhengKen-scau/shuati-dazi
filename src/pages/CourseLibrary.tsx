import { useEffect, useMemo, useState } from 'react'
import rawCatalog from '../data/catalog.json'
import { EmptyState } from '../components/ui'
import { Icon } from '../components/Icons'

interface LibFile {
  id: string
  title: string
  ext: string
  kind: string
  size: number
  sourceTitle?: string
  folder: string
  answer?: string
  shared?: boolean
  length?: number
  topics?: Array<{ label: string; page: number }>
}

interface LibCourse {
  code: string
  name: string
  term: number
  credit: string
  category: string
  page: string
  files: LibFile[]
}

const COURSES = rawCatalog as unknown as LibCourse[]
const TERMS = ['全部', '大一上', '大一下', '大二上', '大二下', '大三上', '大三下', '大四上', '大四下']
const FOLDERS = ['全部', '往年卷', '题库', '复习资料'] as const
type Folder = (typeof FOLDERS)[number]

const WITH_FILES = COURSES.filter((c) => c.files.length > 0)
const TOTAL_FILES = new Set(WITH_FILES.flatMap((c) => c.files.map((f) => f.id))).size

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  const mb = bytes / (1024 * 1024)
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`
}

const INLINE_PREVIEW = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'txt', 'md'])

function fileTone(ext: string): string {
  switch (ext.toLowerCase()) {
    case 'pdf':
      return 'var(--red)'
    case 'doc':
    case 'docx':
      return 'var(--blue)'
    case 'ppt':
    case 'pptx':
      return 'var(--orange)'
    case 'xls':
    case 'xlsx':
    case 'csv':
      return 'var(--green)'
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'webp':
    case 'gif':
      return 'var(--purple)'
    case 'zip':
    case 'rar':
    case '7z':
      return 'var(--brown)'
    case 'txt':
    case 'md':
      return 'var(--teal)'
    default:
      return 'var(--gray)'
  }
}

function uniqueFiles(course: LibCourse): LibFile[] {
  const seen = new Set<string>()
  return course.files.filter((f) => {
    if (seen.has(f.id)) return false
    seen.add(f.id)
    return true
  })
}

function matchesCourse(course: LibCourse, needle: string): { hit: boolean; fileMatches: LibFile[]; count: number } {
  if (!needle) return { hit: true, fileMatches: [], count: uniqueFiles(course).length }
  const files = uniqueFiles(course)
  const courseHit =
    course.name.toLowerCase().includes(needle) ||
    course.code.includes(needle) ||
    course.category.toLowerCase().includes(needle)
  const fileMatches = files.filter(
    (f) =>
      f.title.toLowerCase().includes(needle) ||
      f.kind.toLowerCase().includes(needle) ||
      (f.topics || []).some((t) => t.label.toLowerCase().includes(needle)),
  )
  return { hit: courseHit || fileMatches.length > 0, fileMatches, count: files.length }
}

function FolderIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 7.2A1.7 1.7 0 0 1 5.2 5.5h4.3l2 2.2h7.3a1.7 1.7 0 0 1 1.7 1.7v7.4a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7V7.2Z" />
    </svg>
  )
}

export default function CourseLibrary({ toast }: { toast?: (text: string, kind?: 'info' | 'success' | 'error') => void }) {
  const [view, setView] = useState<'files' | 'plan'>('files')
  const [query, setQuery] = useState('')
  const [term, setTerm] = useState<'全部' | number>('全部')
  const [courseCode, setCourseCode] = useState<string | null>(null)
  const [folder, setFolder] = useState<Folder>('全部')
  const [detail, setDetail] = useState<LibFile | null>(null)

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [courseCode, view])

  useEffect(() => {
    if (!detail) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetail(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [detail])

  const needle = query.trim().toLowerCase()
  const activeCourse = courseCode ? COURSES.find((c) => c.code === courseCode) ?? null : null

  const fileCourses = useMemo(() => {
    return WITH_FILES.map((course) => ({
      course,
      ...matchesCourse(course, needle),
    })).filter((row) => row.hit && (term === '全部' || row.course.term === term))
  }, [needle, term])

  const planGroups = useMemo(() => {
    const filtered = COURSES.filter((course) => {
      if (term !== '全部' && course.term !== term) return false
      if (!needle) return true
      return (
        course.name.toLowerCase().includes(needle) ||
        course.code.includes(needle) ||
        course.category.toLowerCase().includes(needle) ||
        course.files.some((f) => f.title.toLowerCase().includes(needle))
      )
    })
    return [1, 2, 3, 4, 5, 6, 7, 8]
      .map((t) => {
        const items = filtered.filter((c) => c.term === t)
        return {
          term: t,
          label: TERMS[t],
          items,
          withFiles: items.filter((c) => uniqueFiles(c).length > 0),
          withoutFiles: items.filter((c) => uniqueFiles(c).length === 0),
        }
      })
      .filter((g) => g.items.length > 0)
  }, [needle, term])

  if (activeCourse) {
    const files = uniqueFiles(activeCourse)
    const foldersPresent = FOLDERS.filter((f) => f === '全部' || files.some((x) => x.folder === f))
    const visibleFiles = folder === '全部' ? files : files.filter((f) => f.folder === folder)
    return (
      <div className="page lib-page">
        <div className="container page-enter">
          <button type="button" className="lib-back" onClick={() => setCourseCode(null)}>
            <Icon name="chevronLeft" size={17} />
            返回课程目录
          </button>

          <header className="lib-course-head">
            <div className="lib-course-icon"><FolderIcon /></div>
            <div className="lib-course-head-text">
              <h1>{activeCourse.name}</h1>
              <div className="lib-meta-chips">
                <span>{TERMS[activeCourse.term]}</span>
                <span>课程号 {activeCourse.code}</span>
                <span>{activeCourse.category}</span>
                <span>{activeCourse.credit} 学分</span>
              </div>
            </div>
          </header>

          <div className="lib-course-toolbar">
            <div className="lib-folder-tabs" role="tablist" aria-label="资料分类">
              {foldersPresent.map((f) => {
                const count = f === '全部' ? files.length : files.filter((x) => x.folder === f).length
                return (
                  <button
                    key={f}
                    type="button"
                    role="tab"
                    aria-selected={folder === f}
                    className={`lib-folder-tab ${folder === f ? 'active' : ''}`}
                    onClick={() => setFolder(f)}
                  >
                    {f === '全部' ? '全部资料' : f}
                    <span>{count}</span>
                  </button>
                )
              })}
            </div>
            <span className="lib-count-note">{visibleFiles.length} 份资料</span>
          </div>

          {visibleFiles.length === 0 ? (
            <EmptyState icon="folder" title="这个分类还没有资料" text="切到「全部资料」看看其他内容">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFolder('全部')}>
                查看全部资料
              </button>
            </EmptyState>
          ) : (
            <div className="lib-file-list">
              {visibleFiles.map((f) => (
                <button key={f.id} type="button" className="lib-file-row" onClick={() => setDetail(f)}>
                  <span className="lib-file-badge" style={{ color: fileTone(f.ext), background: `color-mix(in srgb, ${fileTone(f.ext)} 12%, transparent)` }}>
                    {(f.ext || 'FILE').toUpperCase()}
                  </span>
                  <span className="lib-file-main">
                    <strong>{f.title}</strong>
                    <small>
                      {f.kind}
                      {f.answer ? ' · 含参考答案' : ''} · {formatSize(f.size)}
                      {f.topics && f.topics.length > 0 ? ` · ${f.topics.slice(0, 2).map((t) => t.label).join('、')}` : ''}
                    </small>
                  </span>
                  <span className="lib-file-folder">{f.folder}</span>
                  <Icon name="chevronRight" size={16} color="var(--text-3)" />
                </button>
              ))}
            </div>
          )}
        </div>

        {detail ? (
          <div className="mat-sheet-backdrop" role="presentation" onClick={() => setDetail(null)}>
            <div className="mat-sheet mat-detail-sheet" role="dialog" aria-modal="true" aria-label={`资料详情：${detail.title}`} onClick={(e) => e.stopPropagation()}>
              <div className="mat-sheet-head">
                <div>
                  <h2>资料详情</h2>
                  <p>{activeCourse.name} · {detail.folder}</p>
                </div>
                <button type="button" className="mat-sheet-close" aria-label="关闭" onClick={() => setDetail(null)}>
                  <Icon name="close" size={16} />
                </button>
              </div>
              <div className="mat-sheet-body">
                <div className="mat-detail-hero">
                  <span className="mat-file-icon xl" style={{ color: fileTone(detail.ext), background: `color-mix(in srgb, ${fileTone(detail.ext)} 14%, var(--bg-elev))` }}>
                    {(detail.ext || 'FILE').toUpperCase()}
                  </span>
                  <div className="mat-detail-title">
                    <h3>{detail.title}</h3>
                    <div className="mat-card-tags">
                      <span className="mat-tag">{detail.kind}</span>
                      {detail.folder !== detail.kind ? <span className="mat-tag subtle">{detail.folder}</span> : null}
                    </div>
                  </div>
                </div>
                <div className="mat-detail-stats lib-detail-stats">
                  <div><span>格式</span><strong>{(detail.ext || '—').toUpperCase()}</strong></div>
                  <div><span>大小</span><strong>{formatSize(detail.size)}</strong></div>
                  <div><span>课程</span><strong>{activeCourse.name}</strong></div>
                </div>
                {detail.topics && detail.topics.length > 0 ? (
                  <div className="mat-detail-block">
                    <span>正文主题</span>
                    <p>{detail.topics.map((t) => `${t.label}（p.${t.page}）`).join('、')}</p>
                  </div>
                ) : null}
                {!INLINE_PREVIEW.has((detail.ext || '').toLowerCase()) ? (
                  <div className="lib-detail-note">
                    <Icon name="file" size={16} />
                    <p>该格式暂不支持在线预览，可下载后用本机软件打开。</p>
                  </div>
                ) : null}
              </div>
              <div className="mat-detail-actions lib-detail-actions">
                {INLINE_PREVIEW.has((detail.ext || '').toLowerCase()) ? (
                  <a
                    className="btn btn-secondary"
                    href={`/files/${detail.id}/preview`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon name="eye" size={16} />
                    在线预览
                  </a>
                ) : null}
                <a className="btn btn-primary" href={`/files/${detail.id}/download`} download>
                  <Icon name="download" size={16} />
                  下载资料
                </a>
                <button
                  type="button"
                  className="btn btn-ghost"
                  aria-label="复制资料名称"
                  onClick={() => {
                    void navigator.clipboard?.writeText(detail.title).then(() => toast?.('已复制资料名称', 'success')).catch(() => toast?.('复制失败，请手动选择文字', 'error'))
                  }}
                >
                  <Icon name="copy" size={16} />
                  复制名称
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="page lib-page">
      <div className="container page-enter">
        <div className="title-row lib-title-row">
          <div>
            <h1 className="large-title">资料库</h1>
            <p className="large-sub">
              {view === 'plan'
                ? `${COURSES.length} 门课程 · ${WITH_FILES.length} 门有资料`
                : `${WITH_FILES.length} 门课程 · ${TOTAL_FILES} 份资料`}
            </p>
          </div>
          <div className="segmented lib-view-toggle" role="tablist" aria-label="资料库视图">
            <button type="button" role="tab" aria-selected={view === 'files'} className={`segmented-item ${view === 'files' ? 'active' : ''}`} onClick={() => { setView('files'); setCourseCode(null) }}>
              课程资料
            </button>
            <button type="button" role="tab" aria-selected={view === 'plan'} className={`segmented-item ${view === 'plan' ? 'active' : ''}`} onClick={() => { setView('plan'); setCourseCode(null) }}>
              培养方案
            </button>
          </div>
        </div>

        <div className="lib-toolbar">
          <div className="search-box lib-search">
            <Icon name="search" size={18} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={view === 'plan' ? '搜索课程名、简称或课程号' : '搜索课程、资料或关键词'}
              aria-label="搜索资料"
            />
            {query ? (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清空搜索">
                <Icon name="close" size={14} />
              </button>
            ) : null}
          </div>
        </div>

        <div className="mat-chips lib-term-chips" role="tablist" aria-label="学期筛选">
          {TERMS.map((label, i) => {
            const value: '全部' | number = i === 0 ? '全部' : i
            const count = view === 'plan'
              ? COURSES.filter((c) => value === '全部' || c.term === value).length
              : WITH_FILES.filter((c) => value === '全部' || c.term === value).length
            return (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={term === value}
                className={`mat-chip ${term === value ? 'active' : ''}`}
                onClick={() => setTerm(value)}
              >
                {label}
                <span className="mat-chip-count">{count}</span>
              </button>
            )
          })}
        </div>

        {view === 'files' ? (
          fileCourses.length === 0 ? (
            <EmptyState icon="search" title="没有找到相关资料" text="换个关键词，或者清除学期筛选再试一次">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setQuery(''); setTerm('全部') }}>
                清空条件
              </button>
            </EmptyState>
          ) : (
            <div className="lib-course-grid">
              {fileCourses.map(({ course, fileMatches, count }) => (
                <button key={course.code} type="button" className="lib-course-card card" onClick={() => { setCourseCode(course.code); setFolder('全部') }}>
                  <span className="lib-course-card-icon"><FolderIcon /></span>
                  <span className="lib-course-card-main">
                    <strong>{course.name}</strong>
                    <small>
                      {TERMS[course.term]} · {course.code} · {count} 份资料
                    </small>
                    {needle && fileMatches.length > 0 ? (
                      <em>匹配资料：{fileMatches.slice(0, 2).map((f) => f.title).join('、')}</em>
                    ) : null}
                  </span>
                  <Icon name="chevronRight" size={18} color="var(--text-3)" />
                </button>
              ))}
            </div>
          )
        ) : planGroups.length === 0 ? (
          <EmptyState icon="search" title="没有找到相关课程" text="换个课程名、简称或课程号试试">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setQuery(''); setTerm('全部') }}>
              清空条件
            </button>
          </EmptyState>
        ) : (
          <div className="lib-plan">
            {planGroups.map((group) => (
              <section key={group.term} className="lib-plan-group">
                <header className="lib-plan-head">
                  <h2>{group.label}</h2>
                  <span>
                    {group.withFiles.length > 0
                      ? `${group.withFiles.length} 门有资料${group.withoutFiles.length ? ` · ${group.withoutFiles.length} 门暂无` : ''}`
                      : `${group.items.length} 门 · 暂无资料`}
                  </span>
                </header>
                <div className="card lib-plan-list">
                  <div className="lib-plan-cols" aria-hidden="true">
                    <span>课程</span>
                    <span>学分</span>
                    <span>资料</span>
                    <span />
                  </div>
                  {group.withFiles.map((course) => {
                    const count = uniqueFiles(course).length
                    return (
                      <button
                        key={course.code}
                        type="button"
                        className="lib-plan-row clickable"
                        onClick={() => { setCourseCode(course.code); setFolder('全部') }}
                      >
                        <span className="lib-plan-name">{course.name}</span>
                        <span className="lib-plan-credit">{course.credit}</span>
                        <span className="lib-plan-count">
                          <span className="lib-plan-pill">{count} 份</span>
                        </span>
                        <Icon name="chevronRight" size={15} color="var(--text-3)" />
                      </button>
                    )
                  })}
                  {group.withoutFiles.length > 0 ? (
                    <>
                      <div className="lib-plan-sep">暂无资料</div>
                      {group.withoutFiles.map((course) => (
                        <div key={course.code} className="lib-plan-row muted">
                          <span className="lib-plan-name">{course.name}</span>
                          <span className="lib-plan-credit">{course.credit}</span>
                          <span className="lib-plan-count">—</span>
                          <span aria-hidden="true" />
                        </div>
                      ))}
                    </>
                  ) : null}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
