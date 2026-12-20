import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const distDir = path.join(__dirname, 'dist')
const port = Number(process.env.PORT) || 3000

const MIME = {
  '.html': 'text/html; charset=utf-8',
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


const server = http.createServer(async (req, res) => {
  let pathname = '/'
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname)
  } catch {
    res.writeHead(400)
    res.end('Bad request')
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
