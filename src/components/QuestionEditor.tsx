import { useState } from 'react'
import type { ParsedQuestion, QuestionType } from '../types'
import { ALL_TYPES, TYPE_LABEL } from '../lib/utils'
import { TypeChip } from './ui'
import { Icon } from './Icons'
import MathText from './MathText'

interface Props {
  q: ParsedQuestion
  index: number
  images: Record<string, string>
  onChange: (next: ParsedQuestion) => void
  onDelete: () => void
  /** Stores a user-selected figure and returns the image key to attach to this question. */
  onAddImage?: (file: File) => Promise<string | null>
}

function nextOptionKey(options: { key: string }[]): string {
  const used = new Set(options.map((o) => o.key))
  for (let i = 0; i < 26; i++) {
    const k = String.fromCharCode(65 + i)
    if (!used.has(k)) return k
  }
  return String.fromCharCode(65 + options.length)
}

export default function QuestionEditor({ q, index, images, onChange, onDelete, onAddImage }: Props) {
  const [open, setOpen] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const groups: string[][] = q.answer_groups && q.answer_groups.length ? q.answer_groups : [['']]
  const isChoice = q.type === 'single' || q.type === 'multiple'

  function patch(part: Partial<ParsedQuestion>) {
    onChange({ ...q, ...part })
  }

  function changeType(t: QuestionType) {
    const next: ParsedQuestion = { ...q, type: t }
    if (t === 'single' || t === 'multiple') {
      let opts = next.options || []
      if (opts.length < 2) {
        opts = [
          { key: 'A', text: '' },
          { key: 'B', text: '' },
          { key: 'C', text: '' },
          { key: 'D', text: '' },
        ]
      }
      next.options = opts
      const keys = opts.map((o) => o.key)
      next.answer = (next.answer || []).filter((a) => keys.includes(a))
      if (t === 'single') next.answer = next.answer.slice(0, 1)
      next.answer_groups = undefined
      next.fill_mode = undefined
    } else if (t === 'judge') {
      next.options = [
        { key: 'T', text: '正确' },
        { key: 'F', text: '错误' },
      ]
      const first = next.answer?.[0]
      next.answer = first === 'T' || first === 'F' ? [first] : []
      next.answer_groups = undefined
      next.fill_mode = undefined
    } else if (t === 'fill') {
      next.options = []
      next.answer_groups = groups.map((g) => (g.length ? g : ['']))
      next.answer = next.answer_groups.map((g) => g[0] || '').filter(Boolean)
      next.fill_mode = next.fill_mode === 'any_order' ? 'any_order' : 'ordered'
    } else {
      next.options = []
      next.answer_groups = undefined
      next.fill_mode = undefined
    }
    onChange(next)
  }

  function setGroups(nextGroups: string[][]) {
    const clean = nextGroups.map((g) => g.map((s) => s.trim()).filter(Boolean))
    onChange({
      ...q,
      answer_groups: clean,
      answer: clean.map((g) => g[0] || '').filter(Boolean),
      fill_mode: q.fill_mode === 'any_order' ? 'any_order' : 'ordered',
    })
  }

  function updateBlank(i: number, primary: string, othersText?: string) {
    const next = groups.map((g) => [...g])
    while (next.length <= i) next.push([''])
    const others = othersText === undefined ? next[i].slice(1) : othersText.split(/[|｜、]/).map((s) => s.trim()).filter(Boolean)
    next[i] = [primary.trim(), ...others].filter((s, idx) => idx === 0 || s)
    setGroups(next)
  }

  async function handleImageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !onAddImage) return
    setImageBusy(true)
    try {
      const key = await onAddImage(file)
      if (key) onChange({ ...q, image: key })
    } finally {
      setImageBusy(false)
    }
  }

  function toggleChoice(key: string) {
    if (q.type === 'single') patch({ answer: [key] })
    else {
      const cur = q.answer || []
      patch({ answer: cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key] })
    }
  }

  return (
    <div className={`qedit-card card ${open ? 'open' : ''}`}>
      <button type="button" className="qedit-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="q-num">{index + 1}</span>
        <span className="qedit-head-main">
          <span className="q-tags">
            <TypeChip type={q.type} />
            {q.is_hot ? (
              <span className="hot-badge">
                <Icon name="flame" size={12} />
                高频
              </span>
            ) : null}
            {!q.answer.length ? <span className="tiny-tag neutral">无答案</span> : null}
            {!q.explanation.trim() ? <span className="tiny-tag neutral">无解析</span> : null}
            {q.type === 'fill' && groups.length > 1 ? (
              <span className="tiny-tag neutral">{q.fill_mode === 'any_order' ? '多空 · 顺序无关' : '多空 · 按顺序'}</span>
            ) : null}
          </span>
          <span className="qedit-stem-clamp">
            <MathText text={q.stem || '（空题干）'} />
          </span>
        </span>
        <span className="qedit-head-right">
          <span className="qedit-edit-hint">{open ? '收起' : '修改'}</span>
          <Icon name="chevronDown" size={18} color="var(--text-3)" className={`q-chevron ${open ? 'rot' : ''}`} />
        </span>
      </button>

      {open ? (
        <div className="qedit-body">
          <label className="field">
            <span className="field-label">题型</span>
            <div className="field-box">
              <select value={q.type} onChange={(e) => changeType(e.target.value as QuestionType)}>
                {ALL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
          </label>

          {q.type === 'essay' ? (
            <label className="field">
              <span className="field-label">大题类别（模拟考试抽题用）</span>
              <div className="field-box">
                <select
                  value={q.exam_kind === 'comprehensive' ? 'comprehensive' : 'short'}
                  onChange={(e) => patch({ exam_kind: e.target.value as 'short' | 'comprehensive' })}
                >
                  <option value="short">简答和计算题</option>
                  <option value="comprehensive">综合题</option>
                </select>
              </div>
            </label>
          ) : null}

          <label className="field">
            <span className="field-label">高频标记</span>
            <button
              type="button"
              className={`hot-toggle ${q.is_hot ? 'on' : ''}`}
              aria-pressed={!!q.is_hot}
              onClick={() => patch({ is_hot: !q.is_hot })}
            >
              <Icon name="flame" size={15} />
              {q.is_hot ? '已标为高频题' : '标为高频题（反复考的重点）'}
            </button>
          </label>

          <label className="field">
            <span className="field-label">题干（支持 LaTeX 公式，如 $x^2$）</span>
            <div className="field-box field-box-area">
              <textarea
                rows={3}
                value={q.stem}
                onChange={(e) => patch({ stem: e.target.value })}
                placeholder="题干内容"
              />
            </div>
          </label>

          <div className="qedit-image-block">
            <div className="field-label">题目配图（选填）</div>
            {q.image && images[q.image] ? (
              <div className="qedit-image">
                <img src={images[q.image]} alt="题目配图" />
                <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => patch({ image: '' })}>
                  移除配图
                </button>
              </div>
            ) : null}
            {onAddImage ? (
              <label className={`btn btn-secondary btn-sm qedit-upload-btn ${imageBusy ? 'busy' : ''}`}>
                <Icon name="upload" size={15} />
                {imageBusy ? '处理中…' : q.image ? '更换配图' : '上传配图'}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  disabled={imageBusy}
                  onChange={handleImageFile}
                />
              </label>
            ) : null}
            <span className="hint">可上传题目截图、手绘图或照片；AI 识别不准时自己传一张</span>
          </div>

          {isChoice ? (
            <div className="qedit-block">
              <div className="field-label">选项（点左侧字母设为正确答案{q.type === 'multiple' ? '，可多选' : ''}）</div>
              <div className="qedit-opts">
                {(q.options || []).map((o, oi) => {
                  const right = (q.answer || []).includes(o.key)
                  return (
                    <div className={`qedit-opt ${right ? 'right' : ''}`} key={`${o.key}-${oi}`}>
                      <button
                        type="button"
                        className={`qedit-opt-key ${right ? 'on' : ''}`}
                        aria-pressed={right}
                        onClick={() => toggleChoice(o.key)}
                        title="设为正确答案"
                      >
                        {o.key}
                      </button>
                      <input
                        type="text"
                        value={o.text}
                        placeholder={`选项 ${o.key} 内容`}
                        onChange={(e) => {
                          const opts = q.options.map((x, xi) => (xi === oi ? { ...x, text: e.target.value } : x))
                          patch({ options: opts })
                        }}
                      />
                      <button
                        type="button"
                        className="qedit-opt-del"
                        aria-label={`删除选项 ${o.key}`}
                        disabled={(q.options || []).length <= 2}
                        onClick={() => {
                          const opts = q.options.filter((_, xi) => xi !== oi)
                          patch({ options: opts, answer: (q.answer || []).filter((k) => k !== o.key) })
                        }}
                      >
                        <Icon name="close" size={15} />
                      </button>
                    </div>
                  )
                })}
              </div>
              {(q.options || []).length < 8 ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => patch({ options: [...(q.options || []), { key: nextOptionKey(q.options || []), text: '' }] })}
                >
                  <Icon name="plus" size={15} />
                  添加选项
                </button>
              ) : null}
            </div>
          ) : null}

          {q.type === 'judge' ? (
            <div className="qedit-block">
              <div className="field-label">正确答案</div>
              <div className="qedit-judge">
                {[
                  ['T', '正确'],
                  ['F', '错误'],
                ].map(([k, label]) => {
                  const right = q.answer?.[0] === k
                  return (
                    <button
                      key={k}
                      type="button"
                      className={`btn btn-sm ${right ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => patch({ answer: right ? [] : [k] })}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}

          {q.type === 'fill' ? (
            <div className="qedit-block">
              <div className="field-label">填空答案（每个空一行，多个可接受写法用顿号「、」分隔）</div>
              <div className="qedit-blanks">
                {groups.map((g, gi) => (
                  <div className="qedit-blank" key={gi}>
                    <span className="qedit-blank-no">第{gi + 1}空</span>
                    <div className="qedit-blank-inputs">
                      <input
                        type="text"
                        placeholder="标准答案"
                        value={g[0] || ''}
                        onChange={(e) => updateBlank(gi, e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="其他写法（用 、 分隔）"
                        value={g.slice(1).join('、')}
                        onChange={(e) => updateBlank(gi, g[0] || '', e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="qedit-opt-del"
                      aria-label={`删除第${gi + 1}空`}
                      disabled={groups.length <= 1}
                      onClick={() => setGroups(groups.filter((_, xi) => xi !== gi))}
                    >
                      <Icon name="close" size={15} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="qedit-fill-foot">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setGroups([...groups, ['']])}>
                  <Icon name="plus" size={15} />
                  添加一个空
                </button>
                {groups.length > 1 ? (
                  <div className="segmented qedit-mode-seg">
                    <button
                      type="button"
                      className={`segmented-item ${q.fill_mode !== 'any_order' ? 'active' : ''}`}
                      onClick={() => patch({ fill_mode: 'ordered' })}
                    >
                      按顺序（换序算错）
                    </button>
                    <button
                      type="button"
                      className={`segmented-item ${q.fill_mode === 'any_order' ? 'active' : ''}`}
                      onClick={() => patch({ fill_mode: 'any_order' })}
                    >
                      顺序无关（可换序）
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {q.type === 'term' || q.type === 'essay' ? (
            <label className="field">
              <span className="field-label">{q.type === 'term' ? '释义 / 标准答案' : '参考答案'}</span>
              <div className="field-box field-box-area">
                <textarea
                  rows={4}
                  value={(q.answer || []).join('\n')}
                  onChange={(e) => patch({ answer: e.target.value ? [e.target.value] : [] })}
                  placeholder="参考答案"
                />
              </div>
            </label>
          ) : null}

          <label className="field">
            <span className="field-label">解析（支持 LaTeX 公式）</span>
            <div className="field-box field-box-area">
              <textarea
                rows={3}
                value={q.explanation}
                onChange={(e) => patch({ explanation: e.target.value })}
                placeholder="解析内容"
              />
            </div>
          </label>

          <div className="qedit-actions">
            <button type="button" className="btn btn-danger-soft btn-sm" onClick={onDelete}>
              <Icon name="trash" size={16} />
              删除这道题
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>
              完成
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
