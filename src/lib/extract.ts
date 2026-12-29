export const MAX_FILE_BYTES = 20 * 1024 * 1024
const MAX_IMAGES = 12
const MAX_IMAGE_BYTES = 6 * 1024 * 1024

const ALLOWED_EXT = ['pdf', 'docx', 'txt', 'md', 'markdown']

export interface ExtractedDoc {
  text: string
  /** key like "图1" → data URL, referenced in text as [[图1]] */
  images: Record<string, string>
}

export function validateFile(file: File): string | null {
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  if (ext === 'doc') return '暂不支持旧版 .doc，请在 Word 里另存为 .docx 或导出 PDF 后再上传'
  if (!ALLOWED_EXT.includes(ext)) return '仅支持 PDF、Word（.docx）、TXT、Markdown 文档'
  if (file.size > MAX_FILE_BYTES) return '文件超过 20MB，请压缩或拆分后再上传'
  if (file.size === 0) return '文件是空的，请换一份文档'
  return null
}

export function titleFromFilename(name: string): string {
  return (
    name
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim()
      .slice(0, 60) || '未命名题库'
  )
}

export async function extractDocument(
  file: File,
  onProgress?: (message: string, ratio?: number) => void,
): Promise<ExtractedDoc> {
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  if (ext === 'txt' || ext === 'md' || ext === 'markdown') {
    onProgress?.('正在读取文本…')
    return { text: cleanExtracted(await file.text()), images: {} }
  }
  if (ext === 'docx') return extractDocx(file, onProgress)
  if (ext === 'pdf') return extractPdf(file, onProgress)
  throw new Error('仅支持 PDF、Word（.docx）、TXT、Markdown 文档')
}

function cleanExtracted(text: string): string {
  return text
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/* ---------------- DOCX ---------------- */

function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(`<div id="wb-root">${html}</div>`, 'text/html')
  const root = doc.getElementById('wb-root')
  if (!root) return ''
  const out: string[] = []
  const BLOCKS = new Set(['P', 'DIV', 'LI', 'TR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'TABLE', 'UL', 'OL', 'SECTION', 'PRE'])
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push(node.nodeValue || '')
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as Element
    const tag = el.tagName
    if (tag === 'BR') {
      out.push('\n')
      return
    }
    if (tag === 'SCRIPT' || tag === 'STYLE') return
    const isBlock = BLOCKS.has(tag)
    if (isBlock) out.push('\n')
    if (tag === 'TD' || tag === 'TH') out.push(' ')
    el.childNodes.forEach(walk)
    if (tag === 'TD' || tag === 'TH') out.push(' ')
    if (isBlock) out.push('\n')
  }
  root.childNodes.forEach(walk)
  return out.join('')
}

async function extractDocx(file: File, onProgress?: (message: string, ratio?: number) => void): Promise<ExtractedDoc> {
  onProgress?.('正在读取 Word 文档…')
  let mod: any
  try {
    mod = await import('mammoth/mammoth.browser.min.js')
  } catch {
    throw new Error('页面资源已更新，请强制刷新（Ctrl/Cmd+Shift+R）后再上传 Word 文档')
  }
  const mammoth = mod.default ?? mod
  const arrayBuffer = await file.arrayBuffer()
  const images: Record<string, string> = {}
  let count = 0
  const options = {
    convertImage: mammoth.images.imgElement(async (image: any) => {
      try {
        if (count >= MAX_IMAGES) return {}
        const base64 = await image.read('base64')
        const contentType = String(image.contentType || 'image/png')
        count += 1
        const key = `图${count}`
        images[key] = `data:${contentType};base64,${base64}`
        return { src: `__IMG_MARKER_${key}__` }
      } catch {
        return {}
      }
    }),
  }
  const result = await mammoth.convertToHtml({ arrayBuffer }, options)
  let html = String(result?.value || '')
  html = html.replace(/<img\b[^>]*__IMG_MARKER_(图\d+)__[^>]*>/gi, ' [[$1]] ')
  html = html.replace(/__IMG_MARKER_(图\d+)__/g, ' [[$1]] ')
  const rawText = cleanExtracted(htmlToText(html))
  const used = new Set<string>()
  for (const m of rawText.matchAll(/\[\[(图\d+)\]\]/g)) used.add(m[1])
  const kept: Record<string, string> = {}
  for (const k of used) {
    if (images[k]) kept[k] = images[k]
  }
  return { text: rawText, images: kept }
}

/* ---------------- PDF ---------------- */

function extractPageText(content: any): string {
  let out = ''
  let line = ''
  let lastY: number | null = null
  for (const raw of content.items as any[]) {
    if (typeof raw?.str !== 'string') continue
    const y = Math.round(Number(raw.transform?.[5] ?? 0))
    if (lastY !== null && Math.abs(y - lastY) > 3) {
      out += line.trimEnd() + '\n'
      line = ''
      lastY = null
    }
    line += raw.str
    if (raw.hasEOL) {
      out += line.trimEnd() + '\n'
      line = ''
      lastY = null
    } else {
      lastY = y
    }
  }
  if (line.trim()) out += line.trimEnd() + '\n'
  return out
}

async function renderPageSnapshot(page: any): Promise<string | null> {
  try {
    const base = page.getViewport({ scale: 1.3 })
    const scale = base.width > 1000 ? 1000 / base.width : 1
    const viewport = scale < 1 ? page.getViewport({ scale: 1.3 * scale }) : base
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.ceil(viewport.width))
    canvas.height = Math.max(1, Math.ceil(viewport.height))
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport, canvas }).promise
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72)
    return dataUrl && dataUrl.startsWith('data:image') ? dataUrl : null
  } catch {
    return null
  }
}

async function extractPdf(file: File, onProgress?: (message: string, ratio?: number) => void): Promise<ExtractedDoc> {
  onProgress?.('正在加载 PDF 解析引擎…')
  const pdfjs: any = await import('pdfjs-dist')
  const workerMod: any = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default
  const data = await file.arrayBuffer()
  const pdf = await pdfjs.getDocument({
    data,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  }).promise

  const imageOps = new Set<number>()
  const drawOps = new Set<number>()
  const OPS = pdfjs.OPS || {}
  for (const key of Object.keys(OPS)) {
    if (/^paint(Image|InlineImage|Jpeg|ImageMask|SolidImage)/.test(key)) imageOps.add(OPS[key])
    // Vector graphics (hand-drawn schematics, geometry figures, charts) are drawn with paths, not embedded images
    if (/^(constructPath|stroke|fill|eoFill|fillStroke|eoFillStroke|closeStroke|closeFillStroke|closeEOFillStroke|shadingFill)$/.test(key)) {
      drawOps.add(OPS[key])
    }
  }

  const images: Record<string, string> = {}
  let imageCount = 0
  let imageBytes = 0
  const pages: string[] = []
  const total = pdf.numPages
  try {
    for (let i = 1; i <= total; i++) {
      onProgress?.(`正在读取第 ${i}/${total} 页并识别配图…`, (i / total) * 0.96)
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      let pageText = extractPageText(content)

      if (imageCount < MAX_IMAGES && imageBytes < MAX_IMAGE_BYTES) {
        try {
          const ops = await page.getOperatorList()
          const fns: number[] = ops.fnArray || []
          const hasImage = fns.some((fn) => imageOps.has(fn))
          const pathOps = fns.filter((fn) => drawOps.has(fn)).length
          const mentionsFigure = /如图|下图|上图|图中|图示|示意|手绘|曲线|折线|柱状|流程|结构|几何|装置|地图|Figure|Fig\.?/i.test(pageText)
          // Hand-drawn / vector figures (no raster image on the page): many path operations, or some drawing ops on a page that talks about a figure
          const hasVectorFigure = pathOps >= 20 || (mentionsFigure && pathOps >= 4)
          if (hasImage || hasVectorFigure) {
            const snapshot = await renderPageSnapshot(page)
            if (snapshot) {
              imageCount += 1
              const key = `图${imageCount}`
              images[key] = snapshot
              imageBytes += snapshot.length
              pageText += `\n[[${key}]]\n`
            }
          }
        } catch {
          /* page without snapshot still contributes text */
        }
      }
      pages.push(pageText)
    }
  } finally {
    try {
      await pdf.destroy()
    } catch {
      /* ignore cleanup error */
    }
  }
  return { text: cleanExtracted(pages.join('\n')), images }
}
