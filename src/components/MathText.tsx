import { useMemo } from 'react'
import katex from 'katex'

interface Segment {
  type: 'text' | 'math'
  value: string
  display?: boolean
}

/** Splits mixed text into plain segments and math segments ($…$, $$…$$, \(…\), \[…\]). */
const segmentCache = new Map<string, Segment[]>()
const htmlCache = new Map<string, string>()

function cacheSet<T>(map: Map<string, T>, key: string, value: T) {
  if (map.size >= 1200) {
    const oldest = map.keys().next().value
    if (oldest !== undefined) map.delete(oldest)
  }
  map.set(key, value)
}

export function splitMathSegments(input: string): Segment[] {
  const src = input || ''
  const cached = segmentCache.get(src)
  if (cached) return cached
  const segs: Segment[] = []
  let text = ''
  let i = 0
  const flush = () => {
    if (text) {
      segs.push({ type: 'text', value: text })
      text = ''
    }
  }
  while (i < src.length) {
    const rest = src.slice(i)
    if (rest.startsWith('$$')) {
      const end = src.indexOf('$$', i + 2)
      if (end > i + 2) {
        flush()
        segs.push({ type: 'math', value: src.slice(i + 2, end), display: true })
        i = end + 2
        continue
      }
    }
    if (rest.startsWith('\\[')) {
      const end = src.indexOf('\\]', i + 2)
      if (end > i + 2) {
        flush()
        segs.push({ type: 'math', value: src.slice(i + 2, end), display: true })
        i = end + 2
        continue
      }
    }
    if (rest.startsWith('\\(')) {
      const end = src.indexOf('\\)', i + 2)
      if (end > i + 2) {
        flush()
        segs.push({ type: 'math', value: src.slice(i + 2, end) })
        i = end + 2
        continue
      }
    }
    if (src[i] === '$') {
      let j = i + 1
      let found = -1
      while (j < src.length) {
        if (src[j] === '\\') {
          j += 2
          continue
        }
        if (src[j] === '$') {
          if (src[j + 1] === '$') {
            j += 2
            continue
          }
          found = j
          break
        }
        j += 1
      }
      if (found > i + 1) {
        const content = src.slice(i + 1, found)
        // Reject currency-like pairs such as "$5 and $10": math must not start/end with whitespace.
        if (content.trim() && !/^\s/.test(content) && !/\s$/.test(content)) {
          flush()
          segs.push({ type: 'math', value: content })
          i = found + 1
          continue
        }
      }
    }
    text += src[i]
    i += 1
  }
  flush()
  cacheSet(segmentCache, src, segs)
  return segs
}

const CIRCLE_NUM = /[\u2460-\u2473\u2776-\u277F\u3251-\u325F\u32B1-\u32BF]/

/** Count visible characters outside $...$ so long formulas don't look like long prose. */
function visibleLength(s: string): number {
  let n = 0
  let inMath = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\') {
      i++
      continue
    }
    if (ch === '$') {
      inMath = !inMath
      continue
    }
    if (!inMath) n++
  }
  return n
}

/**
 * Break dense answer/explanation paragraphs into readable lines:
 * before circled point markers (①②③…), after sentence-ending 。,
 * and after ； inside a long sentence. Never splits inside $...$ math.
 */
export function splitReadableLines(input: string): string[] {
  const src = (input || '').replace(/\r\n?/g, '\n')
  if (!src.trim()) return []
  const lines: string[] = []
  let cur = ''
  let inMath = false
  const flush = () => {
    const t = cur.trim()
    if (t) lines.push(t)
    cur = ''
  }
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (ch === '\\' && i + 1 < src.length) {
      cur += ch + src[i + 1]
      i++
      continue
    }
    if (ch === '$') {
      inMath = !inMath
      cur += ch
      continue
    }
    if (ch === '\n') {
      flush()
      continue
    }
    if (!inMath) {
      if (CIRCLE_NUM.test(ch) && cur.trim().length > 0) {
        flush()
        cur = ch
        continue
      }
      if (ch === '：' && /^[\u2460-\u2473]/.test(cur.trim()) && visibleLength(cur) <= 14) {
        cur += ch
        const next = src[i + 1]
        if (next && next !== '\n') {
          flush()
          continue
        }
      }
      if (ch === '：' && /^[\u2460-\u2473]/.test(cur.trim()) && visibleLength(cur) <= 14) {
        cur += ch
        const next = src[i + 1]
        if (next && next !== '\n') {
          flush()
          continue
        }
      }
      if (ch === '。') {
        cur += ch
        const next = src[i + 1]
        if (next && next !== '\n' && !/[”’」』）)》】]/.test(next)) flush()
        continue
      }
      if (ch === '；' && visibleLength(cur) >= 58) {
        cur += ch
        const next = src[i + 1]
        if (next && next !== '\n') {
          flush()
          continue
        }
      }
    }
    cur += ch
  }
  flush()
  return lines.length ? lines : [src]
}

export function ReadableMathText({ text, className }: { text: string; className?: string }) {
  const lines = useMemo(() => splitReadableLines(text || ''), [text])
  if (lines.length <= 1) return <MathText text={text} className={className} />
  return (
    <span className={`rt-lines ${className ?? ''}`}>
      {lines.map((line, i) => (
        <span className="rt-line" key={i}>
          <MathText text={line} />
        </span>
      ))}
    </span>
  )
}

export default function MathText({ text, className }: { text: string; className?: string }) {
  const nodes = useMemo(() => {
    const segs = splitMathSegments(text || '')
    return segs.map((seg, idx) => {
      if (seg.type === 'text') return <span key={idx}>{seg.value}</span>
      try {
        const cacheKey = `${seg.display ? 'D:' : 'I:'}${seg.value}`
        let html = htmlCache.get(cacheKey)
        if (html === undefined) {
          html = katex.renderToString(seg.value, {
            displayMode: !!seg.display,
            throwOnError: false,
            strict: 'ignore',
            trust: false,
            output: 'html',
          })
          cacheSet(htmlCache, cacheKey, html)
        }
        return (
          <span
            key={idx}
            className={seg.display ? 'math-display' : 'math-inline'}
            // KaTeX output with trust:false is sanitized; plain text never goes through innerHTML.
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )
      } catch {
        return (
          <span key={idx} className="math-fallback">
            {seg.display ? `$$${seg.value}$$` : `$${seg.value}$`}
          </span>
        )
      }
    })
  }, [text])

  return <span className={className}>{nodes}</span>
}
