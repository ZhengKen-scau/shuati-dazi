import { useEffect, useRef, useState } from 'react'
import type { Bank, ParsedQuestion } from '../types'
import type { PageProps } from '../pageTypes'
import { extractDocument, titleFromFilename, validateFile } from '../lib/extract'
import { friendlyAiError, parseQuestionsFromText, type ParseProgress } from '../lib/ai'
import {
  appendQuestionsToBank,
  createBankWithQuestions,
  dbMessage,
  getBank,
  getQuestions,
  listAdmins,
} from '../lib/db'
import { loadMyAi, type PersonalAi } from '../lib/myAi'
import { publicName, stemKey } from '../lib/utils'
import { fileToDataUrl } from '../lib/images'
import { Spinner } from '../components/ui'
import { Icon } from '../components/Icons'
import QuestionEditor from '../components/QuestionEditor'

type Phase = 'choose' | 'extracting' | 'ready' | 'parsing' | 'preview' | 'error'

export default function Upload({
  query,
  session,
  navigate,
  toast,
}: PageProps & { query?: Record<string, string> }) {
  const appendId = Number(query?.bank) || 0
  const isAppendMode = appendId > 0

  const [tab, setTab] = useState<'file' | 'text'>('file')
  const [phase, setPhase] = useState<Phase>('choose')
  const [dragOver, setDragOver] = useState(false)
  const [inputError, setInputError] = useState('')
  const [extractMsg, setExtractMsg] = useState('')
  const [extractRatio, setExtractRatio] = useState<number | null>(null)
  const [text, setText] = useState('')
  const [images, setImages] = useState<Record<string, string>>({})
  const [sourceName, setSourceName] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [pasteText, setPasteText] = useState('')
  const [progress, setProgress] = useState<ParseProgress>({
    stage: 'chunk',
    chunkIndex: 0,
    chunkTotal: 0,
    found: 0,
    note: '正在连接 AI…',
  })
  const [parseError, setParseError] = useState('')
  const [saving, setSaving] = useState(false)
  const [myAi, setMyAi] = useState<PersonalAi | null>(() => loadMyAi())
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminLoaded, setAdminLoaded] = useState(false)
  const [shareToAll, setShareToAll] = useState(true)
  const [parsedQuestions, setParsedQuestions] = useState<ParsedQuestion[]>([])

  // Append-to-existing-bank mode
  const [appendBank, setAppendBank] = useState<Bank | null>(null)
  const [appendLoading, setAppendLoading] = useState(isAppendMode)
  const [appendError, setAppendError] = useState('')

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const parsedRef = useRef<ParsedQuestion[] | null>(null)

  useEffect(() => {
    let cancelled = false
    listAdmins()
      .then((rows) => {
        if (!cancelled) setIsAdmin(rows.some((a) => a.owner_id === session.user.id))
      })
      .catch(() => {
        /* admin check is best effort */
      })
      .finally(() => {
        if (!cancelled) setAdminLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [session.user.id])

  useEffect(() => {
    if (!isAppendMode) return
    let cancelled = false
    setAppendLoading(true)
    setAppendError('')
    ;(async () => {
      try {
        const b = await getBank(appendId)
        if (cancelled) return
        if (!b) {
          setAppendError('要追加的题库不存在或已被删除')
          return
        }
        setAppendBank(b)
      } catch (e: any) {
        if (!cancelled) setAppendError(dbMessage(e))
      } finally {
        if (!cancelled) setAppendLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [appendId, isAppendMode])

  const aiMode: 'personal' | 'builtin' | 'none' = myAi ? 'personal' : isAdmin ? 'builtin' : 'none'
  const needsAiSetup = adminLoaded && aiMode === 'none'
  const canAppend = !!appendBank && (appendBank.owner_id === session.user.id || isAdmin)

  async function handleFile(file: File) {
    setInputError('')
    const problem = validateFile(file)
    if (problem) {
      setInputError(problem)
      return
    }
    setPhase('extracting')
    setExtractMsg('正在读取文档…')
    setExtractRatio(null)
    try {
      const extracted = await extractDocument(file, (msg, ratio) => {
        setExtractMsg(msg)
        setExtractRatio(typeof ratio === 'number' ? ratio : null)
      })
      if (extracted.text.replace(/\s/g, '').length < 20) {
        setPhase('choose')
        setInputError(
          file.name.toLowerCase().endsWith('.pdf')
            ? '这份 PDF 里几乎提取不到文字，可能是扫描件或图片。可以把文字复制出来用「粘贴文本」，或换一份可复制文字的 PDF'
            : '文档里几乎提取不到文字，请检查文件内容后重试',
        )
        return
      }
      setText(extracted.text)
      setImages(extracted.images || {})
      setSourceName(file.name)
      setTitle(isAppendMode ? '' : titleFromFilename(file.name))
      setSubject('')
      parsedRef.current = null
      setParsedQuestions([])
      setPhase('ready')
    } catch (e: any) {
      setPhase('choose')
      setInputError(e?.message || '文档读取失败，请确认文件没有损坏或被加密')
    }
  }

  function usePastedText() {
    const cleaned = pasteText.trim()
    if (cleaned.replace(/\s/g, '').length < 20) {
      setInputError('粘贴的内容太短了，至少要有几道题的题干哦')
      return
    }
    setInputError('')
    setText(cleaned)
    setImages({})
    setSourceName(null)
    setTitle('')
    setSubject('')
    parsedRef.current = null
    setParsedQuestions([])
    setPhase('ready')
  }

  function resetToChoose() {
    setPhase('choose')
    setText('')
    setImages({})
    setSourceName(null)
    setTitle('')
    setSubject('')
    setParseError('')
    setProgress({ stage: 'chunk', chunkIndex: 0, chunkTotal: 0, found: 0, note: '正在连接 AI…' })
    parsedRef.current = null
    setParsedQuestions([])
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function updateParsedAt(index: number, next: ParsedQuestion) {
    setParsedQuestions((prev) => {
      const list = prev.map((q, i) => (i === index ? next : q))
      parsedRef.current = list
      return list
    })
  }

  async function addEditorImage(file: File): Promise<string | null> {
    try {
      const dataUrl = await fileToDataUrl(file)
      const used = new Set(Object.keys(images))
      let n = used.size + 1
      let key = `图${n}`
      while (used.has(key)) {
        n += 1
        key = `图${n}`
      }
      setImages((prev) => ({ ...prev, [key]: dataUrl }))
      return key
    } catch {
      toast('图片读取失败，请换一张图片', 'error')
      return null
    }
  }

  function deleteParsedAt(index: number) {
    setParsedQuestions((prev) => {
      const list = prev.filter((_, i) => i !== index)
      parsedRef.current = list
      return list
    })
  }

  async function saveParsed(questions: ParsedQuestion[]) {
    setSaving(true)
    try {
      if (isAppendMode) {
        if (!appendBank) throw new Error('找不到要追加的题库')
        const existing = await getQuestions(appendBank.id).catch(() => [] as ParsedQuestion[])
        const existingSet = new Set(existing.map((q) => stemKey(q.stem)))
        const fresh: ParsedQuestion[] = []
        for (const q of questions) {
          const k = stemKey(q.stem)
          if (!k || existingSet.has(k)) continue
          existingSet.add(k)
          fresh.push(q)
        }
        if (!fresh.length) {
          setParseError('这些题目在题库里已经全部存在了，没有可追加的新题。可以返回上一步修改，或换一份文档。')
          parsedRef.current = null
          setPhase('error')
          return
        }
        // Remap image keys so new figures don't collide with existing ones (图1, 图2 …)
        let maxImg = 0
        for (const k of Object.keys(appendBank.images || {})) {
          const m = /图(\d+)/.exec(k)
          if (m) maxImg = Math.max(maxImg, Number(m[1]))
        }
        const remap: Record<string, string> = {}
        const extraImages: Record<string, string> = {}
        for (const q of fresh) {
          if (q.image && images[q.image]) {
            if (!remap[q.image]) {
              maxImg += 1
              remap[q.image] = `图${maxImg}`
              extraImages[remap[q.image]] = images[q.image]
            }
            q.image = remap[q.image]
          }
        }
        const updated = await appendQuestionsToBank(appendBank, fresh, extraImages, sourceName)
        toast(
          `已追加 ${fresh.length} 道新题${fresh.length < questions.length ? `（跳过 ${questions.length - fresh.length} 道重复题）` : ''}，题库现在共 ${updated.question_count} 题`,
          'success',
        )
        navigate(`/bank/${updated.id}`)
        return
      }

      const finalTitle =
        title.trim() || sourceName?.replace(/\.[^.]+$/, '') || `我的题库 ${new Date().getMonth() + 1}/${new Date().getDate()}`
      const finalSubject = subject.trim()
      const bankImages: Record<string, string> = {}
      for (const q of questions) {
        if (q.image && images[q.image] && !bankImages[q.image]) bankImages[q.image] = images[q.image]
      }
      const bank = await createBankWithQuestions(
        {
          title: finalTitle.slice(0, 80),
          subject: finalSubject ? finalSubject.slice(0, 30) : null,
          sourceName,
          ownerName: session.user.name ?? null,
          authorName: publicName(session.user),
          isPublic: shareToAll,
          images: bankImages,
        },
        questions,
      )
      toast(`题库已生成，共 ${questions.length} 道题`, 'success')
      navigate(`/bank/${bank.id}`)
    } catch (e: any) {
      setParseError(`题目已识别，但${isAppendMode ? '追加' : '保存'}时出错：${dbMessage(e)}`)
      parsedRef.current = questions
      setPhase('error')
    } finally {
      setSaving(false)
    }
  }

  async function startParse() {
    if (!text.trim()) return
    if (aiMode === 'none') {
      toast('请先在「我的」里配置你自己的 AI', 'info')
      navigate('/profile')
      return
    }
    parsedRef.current = null
    setParseError('')
    setPhase('parsing')
    setProgress({ stage: 'chunk', chunkIndex: 0, chunkTotal: 0, found: 0, note: '正在连接 AI…' })
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const res = await parseQuestionsFromText(text, {
        signal: controller.signal,
        personalAi: myAi,
        onProgress: (p) => setProgress(p),
      })
      if (!res.questions.length) {
        setParseError('没有从这篇文档里识别出题目。请确认文档里有完整的题干和选项；如果是扫描版 PDF，需要先转成可复制的文字。')
        setPhase('error')
        return
      }
      parsedRef.current = res.questions
      setParsedQuestions(res.questions)
      setProgress((p) => ({ ...p, note: '解析完成', found: res.questions.length }))
      setPhase('preview')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err: any) {
      const aborted = err?.name === 'AbortError' || controller.signal.aborted
      if (aborted) {
        setPhase('ready')
        toast('已取消解析', 'info')
        return
      }
      setParseError(friendlyAiError(err))
      setPhase('error')
    } finally {
      abortRef.current = null
    }
  }

  function cancelParse() {
    abortRef.current?.abort()
  }

  const ratioPct =
    progress.chunkTotal > 0 ? Math.round((Math.min(progress.chunkIndex, progress.chunkTotal) / progress.chunkTotal) * 100) : 6

  if (isAppendMode && appendLoading) {
    return (
      <div className="page">
        <div className="container narrow">
          <div className="card parsing-card">
            <Spinner size={28} color="var(--blue)" />
            <p className="parsing-note">正在打开题库…</p>
          </div>
        </div>
      </div>
    )
  }

  if (isAppendMode && appendError) {
    return (
      <div className="page">
        <div className="container narrow">
          <div className="card parsing-card">
            <div className="error-orb">
              <Icon name="alert" size={30} />
            </div>
            <h2>打不开这个题库</h2>
            <p className="parsing-note error-text">{appendError}</p>
            <button type="button" className="btn btn-primary btn-block" onClick={() => navigate('/banks')}>
              返回题库
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (isAppendMode && appendBank && adminLoaded && !canAppend) {
    return (
      <div className="page">
        <div className="container narrow">
          <div className="card parsing-card">
            <div className="error-orb">
              <Icon name="alert" size={30} />
            </div>
            <h2>没有权限向这个题库追加资料</h2>
            <p className="parsing-note error-text">只有题库主人或管理员能加题。</p>
            <button type="button" className="btn btn-primary btn-block" onClick={() => navigate(`/bank/${appendBank.id}`)}>
              返回题库
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="container narrow page-enter">
        <div className="title-row">
          <div>
            <h1 className="large-title">{isAppendMode ? '追加资料' : '新建题库'}</h1>
            <p className="large-sub">
              {isAppendMode
                ? `向《${appendBank?.title || '题库'}》里追加更多题目，原有题目保留`
                : '上传文档或粘贴文字，AI 帮你拆成一道一道的题'}
            </p>
          </div>
        </div>

        {needsAiSetup && (phase === 'choose' || phase === 'extracting') ? (
          <div className="card notice-card">
            <span className="notice-icon">
              <Icon name="sparkles" size={28} />
            </span>
            <h2>上传文档需要先配置你自己的 AI</h2>
            <p>
              为了不让某一个人的 AI 额度被所有人用完，同学们上传文档时用的是各自的 AI。配置一次，以后一直能用；也可以直接去刷大家共享出来的题库。
            </p>
            <div className="stack-actions">
              <button type="button" className="btn btn-primary btn-block" onClick={() => navigate('/profile')}>
                去配置我的 AI
              </button>
              <button type="button" className="btn btn-secondary btn-block" onClick={() => navigate('/banks')}>
                去刷共享题库
              </button>
            </div>
          </div>
        ) : phase === 'choose' || phase === 'extracting' ? (
          <div className="card upload-card">
            <div className="segmented" role="tablist" aria-label="导入方式">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'file'}
                className={`segmented-item ${tab === 'file' ? 'active' : ''}`}
                onClick={() => {
                  setTab('file')
                  setInputError('')
                }}
              >
                上传文件
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'text'}
                className={`segmented-item ${tab === 'text' ? 'active' : ''}`}
                onClick={() => {
                  setTab('text')
                  setInputError('')
                }}
              >
                粘贴文字
              </button>
            </div>

            {tab === 'file' ? (
              phase === 'extracting' ? (
                <div className="extracting-box">
                  <Spinner size={30} color="var(--blue)" />
                  <strong>{extractMsg}</strong>
                  <div className="progress-track lg">
                    <span
                      className="progress-fill"
                      style={{ width: extractRatio !== null ? `${Math.round(extractRatio * 100)}%` : '30%' }}
                    />
                  </div>
                  <span className="hint">文件只在你自己的设备上读取文字，不会上传原文件</span>
                </div>
              ) : (
                <>
                  <div
                    className={`dropzone ${dragOver ? 'over' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click()
                    }}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setDragOver(true)
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault()
                      setDragOver(false)
                      const f = e.dataTransfer.files?.[0]
                      if (f) handleFile(f)
                    }}
                  >
                    <span className="dropzone-icon">
                      <Icon name="upload" size={30} strokeWidth={1.9} />
                    </span>
                    <strong>点击选择文件，或拖到这里</strong>
                    <span className="hint">支持 PDF、Word（.docx）、TXT、Markdown · 单个文件不超过 20MB</span>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.markdown"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) handleFile(f)
                    }}
                  />
                  <div className="upload-tips">
                    <div className="upload-tip">
                      <Icon name="check" size={17} />
                      <span>往年试卷、老师发的题库、复习提纲都可以</span>
                    </div>
                    <div className="upload-tip">
                      <Icon name="check" size={17} />
                      <span>答案和解析 AI 会一起整理，原文没有的会由 AI 补写</span>
                    </div>
                    <div className="upload-tip">
                      <Icon name="alert" size={17} />
                      <span>扫描版 PDF（图片）提取不到文字，请先转成文字版</span>
                    </div>
                  </div>
                </>
              )
            ) : (
              <>
                <textarea
                  className="paste-area"
                  placeholder={'把题目粘贴到这里，例如：\n\n1. 下列关于……的说法，正确的是（ ）\nA. ……\nB. ……\n答案：A\n解析：……'}
                  value={pasteText}
                  onChange={(e) => {
                    setPasteText(e.target.value)
                    setInputError('')
                  }}
                />
                <div className="paste-foot">
                  <span className="hint">{pasteText.length} 字</span>
                  <button type="button" className="btn btn-primary" onClick={usePastedText} disabled={pasteText.trim().length === 0}>
                    使用这段文字
                  </button>
                </div>
              </>
            )}

            {inputError ? (
              <div className="form-error" role="alert">
                <Icon name="alert" size={18} />
                <span>{inputError}</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {phase === 'ready' && (
          <div className="card upload-card">
            <div className="source-row">
              <span className="source-icon">
                <Icon name={sourceName ? 'file' : 'book'} size={22} />
              </span>
              <div className="source-main">
                <strong>{sourceName || '粘贴的文字'}</strong>
                <span>
                  已提取 {text.length.toLocaleString()} 字
                  {Object.keys(images).length > 0 ? ` · 含 ${Object.keys(images).length} 张配图` : ''}
                </span>
              </div>
              <button type="button" className="link-btn" onClick={resetToChoose}>
                换一份
              </button>
            </div>

            {isAppendMode && appendBank ? (
              <div className="append-banner">
                <Icon name="library" size={20} />
                <div>
                  <strong>将追加到：《{appendBank.title}》</strong>
                  <span>
                    现有 {appendBank.question_count} 道题 · 新题会按题干自动去重，原有题目和共享设置保持不变
                  </span>
                </div>
              </div>
            ) : (
              <div className="form-grid">
                <label className="field">
                  <span className="field-label">题库名称</span>
                  <div className="field-box">
                    <input
                      type="text"
                      placeholder="例如：高等数学上册期末"
                      value={title}
                      maxLength={60}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                </label>
                <label className="field">
                  <span className="field-label">科目（选填）</span>
                  <div className="field-box">
                    <input
                      type="text"
                      placeholder="例如：高等数学"
                      value={subject}
                      maxLength={20}
                      onChange={(e) => setSubject(e.target.value)}
                    />
                  </div>
                </label>
              </div>
            )}

            <div className="preview-box">
              <div className="preview-head">文字预览（前 600 字）</div>
              <pre>{text.slice(0, 600)}{text.length > 600 ? '…' : ''}</pre>
            </div>

            <div className="ai-mode-row">
              <Icon name="sparkles" size={16} />
              <span>
                {myAi ? (
                  <>将使用你的 AI：<b>{myAi.model}</b></>
                ) : isAdmin ? (
                  <>将使用应用内置 AI（管理员）</>
                ) : (
                  <>未配置 AI，无法解析</>
                )}
              </span>
              {myAi ? (
                <button type="button" className="link-btn" onClick={() => navigate('/profile')}>
                  修改
                </button>
              ) : null}
            </div>

            {!isAppendMode ? (
              <button
                type="button"
                role="switch"
                aria-checked={shareToAll}
                className={`switch-row ${shareToAll ? 'on' : ''}`}
                onClick={() => setShareToAll((v) => !v)}
              >
                <span className="switch-text">
                  <strong>共享给所有人</strong>
                  <small>其他同学登录后就能在「共享题库」里刷这套题，并留言讨论</small>
                </span>
                <span className={`switch ${shareToAll ? 'on' : ''}`}>
                  <i />
                </span>
              </button>
            ) : null}

            <button type="button" className="btn btn-primary btn-block btn-lg" onClick={startParse}>
              <Icon name="sparkles" size={20} />
              {isAppendMode ? '开始 AI 拆题并追加' : '开始 AI 拆题'}
            </button>
            <p className="center-hint">
              AI 会识别选择、判断、填空、名词解释和大题，整理答案与解析；拆完后先给你核对修改，再保存
            </p>
          </div>
        )}

        {phase === 'parsing' && (
          <div className="card parsing-card">
            <div className="parsing-orb">
              <Icon name="sparkles" size={34} />
            </div>
            <h2>{progress.chunkTotal > 0 && progress.chunkIndex >= progress.chunkTotal ? '正在收尾…' : 'AI 正在拆题'}</h2>
            <p className="parsing-note">
              {progress.chunkTotal > 0
                ? `第 ${Math.min(progress.chunkIndex + 1, progress.chunkTotal)} / ${progress.chunkTotal} 段 · ${progress.note}`
                : progress.note}
            </p>
            <div className="progress-track lg">
              <span className="progress-fill" style={{ width: `${Math.max(4, ratioPct)}%` }} />
            </div>
            <div className="parsing-found">
              已识别 <b>{progress.found}</b> 道题
            </div>
            <p className="center-hint">保持页面打开，解析完成后会先让你核对和修改题目</p>
            <button type="button" className="btn btn-secondary btn-block" onClick={cancelParse}>
              取消解析
            </button>
          </div>
        )}

        {phase === 'preview' && (
          <>
            <div className="card preview-top">
              <div className="preview-top-head">
                <div>
                  <h2>检查并修改题目</h2>
                  <p>
                    共 {parsedQuestions.length} 道题 ·{' '}
                    {isAppendMode && appendBank
                      ? `将追加到《${appendBank.title}》`
                      : `保存为《${title.trim() || sourceName?.replace(/\.[^.]+$/, '') || '未命名题库'}》`}
                  </p>
                </div>
                <span className="pill-soft">点题目可修改</span>
              </div>
              <p className="preview-top-tip">AI 拆出来的答案、解析可能有小错，看到不满意的直接点开改，确认无误再保存。</p>
            </div>

            {parsedQuestions.length === 0 ? (
              <div className="card subtle-empty">
                <p>题目都被删掉了，返回上一步重新来一次吧</p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPhase('ready')}>
                  返回上一步
                </button>
              </div>
            ) : (
              <div className="qedit-list">
                {parsedQuestions.map((q, idx) => (
                  <QuestionEditor
                    key={idx}
                    q={q}
                    index={idx}
                    images={images}
                    onChange={(nq) => updateParsedAt(idx, nq)}
                    onDelete={() => deleteParsedAt(idx)}
                    onAddImage={addEditorImage}
                  />
                ))}
              </div>
            )}

            <div className="preview-actions">
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setPhase('ready')}>
                返回上一步
              </button>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={saving || parsedQuestions.length === 0}
                onClick={() => saveParsed(parsedQuestions)}
              >
                {saving
                  ? '正在保存…'
                  : isAppendMode
                    ? `确认追加（${parsedQuestions.length} 题）`
                    : `确认保存题库（${parsedQuestions.length} 题）`}
              </button>
            </div>
            <p className="center-hint subtle preview-bottom-hint">
              {isAppendMode ? '重复的题目会被自动跳过，只追加新题' : '保存后可以在题库详情里继续改名字、追加上传新资料'}
            </p>
          </>
        )}

        {phase === 'error' && (
          <div className="card parsing-card">
            <div className="error-orb">
              <Icon name="alert" size={32} />
            </div>
            <h2>{parsedRef.current ? '保存没成功' : '这次没拆出来'}</h2>
            <p className="parsing-note error-text">{parseError}</p>
            <div className="stack-actions">
              {parsedRef.current ? (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  disabled={saving}
                  onClick={() => saveParsed(parsedRef.current as ParsedQuestion[])}
                >
                  {saving ? '正在保存…' : `重试保存（${parsedRef.current.length} 道题）`}
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-block" onClick={startParse}>
                  再试一次
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => setPhase(parsedRef.current ? 'preview' : 'ready')}
              >
                返回修改
              </button>
              <button type="button" className="btn btn-ghost btn-block" onClick={resetToChoose}>
                重新选择文档
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
