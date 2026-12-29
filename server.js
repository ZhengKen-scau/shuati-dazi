import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const distDir = path.join(__dirname, 'dist')
const port = Number(process.env.PORT) || 3000

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv; charset=utf-8',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.gif': 'image/gif',
  '.md': 'text/markdown; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
}


const materialsRoot = path.join(__dirname, 'materials')
let materialManifest = {}
try {
  materialManifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'materials-manifest.json'), 'utf8'))
} catch {
  materialManifest = {}
}

const INLINE_PREVIEW = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'txt', 'md'])

function serveMaterial(req, res, key, action) {
  const item = materialManifest[key]
  if (!item) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Not found')
    return
  }
  const filePath = path.resolve(materialsRoot, item.path)
  if (!filePath.startsWith(materialsRoot + path.sep)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }
  let stat
  try {
    stat = fs.statSync(filePath)
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Missing file')
    return
  }
  if (!stat.isFile()) {
    res.writeHead(404)
    res.end('Not found')
    return
  }
  const ext = item.ext || path.extname(filePath).slice(1).toLowerCase()
  if (action === 'preview' && !INLINE_PREVIEW.has(ext)) {
    res.writeHead(415, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Preview not supported for this format')
    return
  }
  const mime = MIME['.' + ext] || 'application/octet-stream'
  const disposition = action === 'download' ? 'attachment' : 'inline'
  const encodedName = encodeURIComponent(item.name || path.basename(filePath))
  const headers = {
    'Content-Type': mime,
    'Content-Disposition': `${disposition}; filename*=UTF-8''${encodedName}`,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  }
  if (req.method === 'HEAD') {
    res.writeHead(200, { ...headers, 'Content-Length': stat.size })
    res.end()
    return
  }
  const range = req.headers.range
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (match) {
      let start = match[1] ? Number(match[1]) : 0
      let end = match[2] ? Number(match[2]) : stat.size - 1
      if (!match[1] && match[2]) {
        start = Math.max(0, stat.size - Number(match[2]))
        end = stat.size - 1
      }
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && end < stat.size) {
        res.writeHead(206, {
          ...headers,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': end - start + 1,
        })
        fs.createReadStream(filePath, { start, end }).pipe(res)
        return
      }
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
      res.end()
      return
    }
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size })
  fs.createReadStream(filePath).pipe(res)
}

const server = http.createServer(async (req, res) => {
  let pathname = '/'
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname)
  } catch {
    res.writeHead(400)
    res.end('Bad request')
    return
  }

  const fileMatch = /^\/files\/([0-9a-f]{64})\/(preview|download)$/.exec(pathname)
  if (fileMatch && (req.method === 'GET' || req.method === 'HEAD')) {
    serveMaterial(req, res, fileMatch[1], fileMatch[2])
    return
  }

  const normalized = path.normalize(path.join(distDir, pathname))
  if (!normalized.startsWith(distDir)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }

  let filePath = normalized
  let stat = null
  try {
    stat = fs.statSync(filePath)
  } catch {
    stat = null
  }
  if (!stat || stat.isDirectory()) {
    // Never serve index.html for a missing asset: that would give browsers a
    // "text/html is not a valid JavaScript MIME type" error after a redeploy.
    if (/\.[a-z0-9]+$/i.test(pathname)) {
      const requestedExt = path.extname(pathname).toLowerCase()
      res.writeHead(404, {
        'Content-Type': MIME[requestedExt] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      res.end('Asset not found')
      return
    }
    // Single-page app: fall back to index.html (hash routing keeps paths at /)
    filePath = path.join(distDir, 'index.html')
    try {
      stat = fs.statSync(filePath)
    } catch {
      res.writeHead(404)
      res.end('Not built')
      return
    }
  }

  const ext = path.extname(filePath).toLowerCase()
  const isAsset = filePath.includes(`${path.sep}assets${path.sep}`)
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-store',
  })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  fs.createReadStream(filePath).pipe(res)
})

server.listen(port, '0.0.0.0', () => {
  console.log(`shuati-mate listening on http://0.0.0.0:${port}`)
})
