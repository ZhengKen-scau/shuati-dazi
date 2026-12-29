import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Bank, Question } from '../types'
import { Icon } from './Icons'
import {
  blueprintRows,
  blueprintTotals,
  buildExamPaper,
  EXAM_CATEGORIES,
  formatPoints,
  isGeodesyBank,
  officialExamPreset,
  type ExamBlueprintRow,
  type ExamPaper,
} from '../lib/exam'

interface Props {
  bank: Bank
  questions: Question[]
  open: boolean
  onClose: () => void
  onStart: (paper: ExamPaper) => void
}

export default function ExamSetup({ bank, questions, open, onClose, onStart }: Props) {
  const official = useMemo(() => officialExamPreset(bank, questions), [bank, questions])
  const [rows, setRows] = useState<ExamBlueprintRow[]>(() => blueprintRows(bank, questions))
  const [duration, setDuration] = useState(official.durationMin)

  const resetToOfficial = useCallback(() => {
    setRows(blueprintRows(bank, questions))
    setDuration(officialExamPreset(bank, questions).durationMin)
  }, [bank, questions])

  useEffect(() => {
    if (open) resetToOfficial()
  }, [open, resetToOfficial])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const officialTotal = blueprintTotals(official.rows)
  const totals = blueprintTotals(rows)
  const officialNote = `${isGeodesyBank(bank) ? '官方标准' : '推荐'} ${official.durationMin} 分钟${isGeodesyBank(bank) ? '（2 小时）' : ''}`
  const officialLine = official.rows
    .map((r) => {
      const label = EXAM_CATEGORIES.find((c) => c.key === r.key)?.label ?? r.key
      return `${label} ${r.count} 题 × ${formatPoints(r.score)} 分`
    })
    .join(' · ')

  const badRows = rows.filter((r) => r.count > 0 && !(r.score > 0))
  const error =
    totals.count <= 0
      ? '至少选择 1 道题才能组卷'
      : badRows.length
        ? `${badRows.map((r) => r.label).join('、')}的分值需要大于 0`
        : duration < 10
          ? '考试时长至少 10 分钟'
          : ''

  function changeCount(key: ExamBlueprintRow['key'], delta: number) {
    setRows((prev) =>
      prev.map((r) =>
        r.key === key ? { ...r, count: Math.max(0, Math.min(r.available, r.count + delta)) } : r,
      ),
    )
  }

  function changeScore(key: ExamBlueprintRow['key'], raw: string) {
    const n = raw === '' ? 0 : Number(raw)
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, score: Number.isFinite(n) ? Math.min(999, Math.max(0, n)) : 0 } : r)),
    )
  }

  function start() {
    if (error) return
    const blueprint = rows.map(({ key, count, score }) => ({ key, count, score }))
    const paper = buildExamPaper(blueprint, questions, duration)
    if (!paper.items.length) return
    onStart(paper)
  }

  return (
    <div className="exam-modal-backdrop" onClick={onClose}>
      <div
        className="exam-modal"
        role="dialog"
        aria-modal="true"
        aria-label="模拟考试设置"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="exam-modal-head">
          <div>
            <h2>模拟考试</h2>
            <p>{bank.title}</p>
          </div>
          <button type="button" className="icon-btn" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="exam-modal-body">
          <div className="exam-official-card">
            <div className="exam-official-top">
              <span className="exam-official-badge">
                <Icon name="trophy" size={14} />
                {isGeodesyBank(bank) ? '官方考试标准' : '推荐组卷方案'}
              </span>
              <button type="button" className="exam-restore-btn" onClick={resetToOfficial}>
                恢复默认
              </button>
            </div>
            <div className="exam-official-meta">
              <b>{formatPoints(officialTotal.score)} 分</b>
              <span>·</span>
              <b>{official.durationMin} 分钟</b>
              <span>·</span>
              <span>{officialTotal.count} 题</span>
            </div>
            <p>{officialLine}</p>
          </div>

          <div className="exam-block-title">
            <span>题型与分值</span>
            <b>
              共 {totals.count} 题 · {formatPoints(totals.score)} 分
            </b>
          </div>

          <div className="exam-rows">
            {rows.map((r) => (
              <div className={`exam-row ${r.available === 0 ? 'disabled' : ''}`} key={r.key}>
                <div className="exam-row-top">
                  <strong>{r.label}</strong>
                  <span>
                    题库 {r.available} 道{r.available === 0 ? '（暂无）' : ''} · 小计 {formatPoints(r.count * r.score)} 分
                  </span>
                </div>
                <div className="exam-row-ctl">
                  <div className="exam-stepper" role="group" aria-label={`${r.label}题数`}>
                    <button
                      type="button"
                      aria-label={`减少${r.label}题数`}
                      disabled={r.count <= 0}
                      onClick={() => changeCount(r.key, -1)}
                    >
                      −
                    </button>
                    <span>{r.count} 题</span>
                    <button
                      type="button"
                      aria-label={`增加${r.label}题数`}
                      disabled={r.count >= r.available}
                      onClick={() => changeCount(r.key, 1)}
                    >
                      +
                    </button>
                  </div>
                  <label className="exam-score-input">
                    <span>每题</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0.5}
                      max={999}
                      step={0.5}
                      value={r.score}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => changeScore(r.key, e.target.value)}
                    />
                    <span>分</span>
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className="exam-duration-row">
            <div className="exam-duration-text">
              <strong>考试时长</strong>
              <span>{officialNote}</span>
            </div>
            <div className="exam-stepper" role="group" aria-label="考试时长">
              <button type="button" aria-label="减少5分钟" disabled={duration <= 10} onClick={() => setDuration((d) => Math.max(10, d - 5))}>
                −
              </button>
              <span>{duration} 分钟</span>
              <button type="button" aria-label="增加5分钟" disabled={duration >= 300} onClick={() => setDuration((d) => Math.min(300, d + 5))}>
                +
              </button>
            </div>
          </div>

          {error ? (
            <div className="exam-modal-error" role="alert">
              <Icon name="alert" size={16} />
              <span>{error}</span>
            </div>
          ) : (
            <p className="exam-modal-tip">开始后从题库按题型随机抽题组卷，交卷后可对照答案逐题自评。</p>
          )}
        </div>

        <div className="exam-modal-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn-primary exam-start-btn" disabled={!!error} onClick={start}>
            <Icon name="exam" size={18} />
            开始考试
          </button>
        </div>
      </div>
    </div>
  )
}
