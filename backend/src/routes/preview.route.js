/**
 * Lippid Hybrid Preview Route  v3.0 — Render/Cloud Compatible
 *
 * ─── THE FIX ─────────────────────────────────────────────────────────────────
 *
 * v2.x returned `url: "http://localhost:19XXX"` to the browser.
 * On Render (or any cloud), those ports are NOT reachable from the browser.
 * The browser is on a different machine from the backend.
 *
 * v3.0 routes ALL preview traffic through the single Express server:
 *
 *   Build mode → GET /preview/serve/:sessionId/*
 *     Express reads files from the built dist/ directory and serves them
 *     directly in the response. No extra port or server needed.
 *
 *   Dev mode   → GET /preview/proxy/:sessionId/*
 *     Express proxies the request to http://127.0.0.1:internalPort
 *     using Node's built-in http module. No extra dependencies.
 *
 * What the frontend receives:
 *   Build: { mode:'build', previewPath:'/preview/serve/SESSION_ID' }
 *   Dev:   { mode:'dev',   previewPath:'/preview/proxy/SESSION_ID' }
 *
 *   The frontend sets:
 *     iframe src = BACKEND_URL + previewPath
 *   e.g. https://lippid-api.onrender.com/preview/serve/abc123
 *
 * ─── ENDPOINTS ───────────────────────────────────────────────────────────────
 *  POST   /preview                        Start preview
 *  GET    /preview/status/:sessionId      Poll status
 *  GET    /preview/serve/:sessionId/*     Serve build output files
 *  GET    /preview/proxy/:sessionId/*     Proxy to internal dev server
 *  DELETE /preview/:sessionId             Destroy session
 */

import { Router }   from 'express'
import { randomUUID } from 'crypto'
import http         from 'http'
import { createReadStream, existsSync, statSync } from 'fs'
import { join, extname, resolve } from 'path'

import { generatePreview }               from '../services/previewEngine.js'
import { detectPreviewMode, getModeInfo } from '../services/previewDetector.js'
import { runBuildPreview }               from '../services/buildRunner.js'
import { runDevPreview }                 from '../services/devRunner.js'
import { validateFiles }                 from '../middleware/validateInput.js'
import { parseLimiter }                  from '../middleware/rateLimit.js'
import {
  getSessionStatus,
  getSession,
  destroySessionFull,
  getAllSessions,
} from '../services/sessionManager.js'

const router = Router()

// ─── Result store ─────────────────────────────────────────────────────────────

const pendingResults = new Map()
const RESULT_TTL_MS  = 30 * 60 * 1000

setInterval(() => {
  const now = Date.now()
  for (const [id, r] of pendingResults.entries()) {
    if (now - r.createdAt > RESULT_TTL_MS) pendingResults.delete(id)
  }
  if (pendingResults.size > 200) {
    [...pendingResults.entries()]
      .sort((a, b) => a[1].createdAt - b[1].createdAt)
      .slice(0, 100)
      .forEach(([k]) => pendingResults.delete(k))
  }
}, 10 * 60 * 1000).unref()

// ─── MIME types ───────────────────────────────────────────────────────────────

const MIME = {
  '.html':  'text/html; charset=utf-8',
  '.js':    'application/javascript; charset=utf-8',
  '.mjs':   'application/javascript; charset=utf-8',
  '.jsx':   'application/javascript; charset=utf-8',
  '.css':   'text/css; charset=utf-8',
  '.json':  'application/json',
  '.svg':   'image/svg+xml',
  '.png':   'image/png',
  '.jpg':   'image/jpeg',
  '.jpeg':  'image/jpeg',
  '.ico':   'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff':  'font/woff',
  '.ttf':   'font/ttf',
  '.map':   'application/json',
  '.webp':  'image/webp',
  '.txt':   'text/plain',
}

function getMime(filePath) {
  return MIME[extname(filePath).toLowerCase()] || 'application/octet-stream'
}

// ─── POST /preview ─────────────────────────────────────────────────────────────

router.post('/', parseLimiter, validateFiles, async (req, res) => {
  const { files, projectType } = req.body

  if (!files?.length) {
    return res.status(400).json({ error: 'No files provided' })
  }

  const mode = detectPreviewMode(files)
  const info = getModeInfo(mode)

  console.log(`[Preview] mode=${mode} files=${files.length}`)

  // ── ⚡ Instant — return HTML blob synchronously ────────────────────────────
  if (mode === 'instant') {
    try {
      const preview = generatePreview(files, projectType || detectTypeFromFiles(files))
      return res.json({
        mode:        'instant',
        modeLabel:   info.label,
        previewHtml: preview.content,
        simplified:  preview.simplified || false,
        fallback:    preview.fallback   || false,
      })
    } catch (err) {
      console.error('[Preview/instant]', err.message)
      return res.status(500).json({ error: 'Instant preview failed: ' + err.message })
    }
  }

  // ── 🔨🚀 Build / Dev — async ──────────────────────────────────────────────
  const sessionId = randomUUID()
  const runner    = mode === 'build' ? runBuildPreview : runDevPreview

  const onProgress = ({ step, message }) => {
    console.log(`[Preview/${mode}/${sessionId.slice(0,8)}] ${step}: ${message}`)
    const s = getSession(sessionId)
    if (s) { s.logs.push(`[${step}] ${message}`); s.status = step }
  }

  runner(sessionId, files, onProgress)
    .then(result => {
      // Build result has: { distDir, sessionId, mode }
      // Dev result has:   { internalPort, sessionId, mode }

      // Build the path the BROWSER will use to load the preview
      // Both go through this Express server — Render-compatible
      const previewPath = mode === 'build'
        ? `/preview/serve/${sessionId}`
        : `/preview/proxy/${sessionId}`

      pendingResults.set(sessionId, {
        status:       'ready',
        mode:         result.mode,
        previewPath,
        // For build: store distDir reference
        distDir:      result.distDir || null,
        // For dev: store internal port
        internalPort: result.internalPort || null,
        createdAt:    Date.now(),
      })

      console.log(`[Preview/${mode}/${sessionId.slice(0,8)}] ✓ Ready → ${previewPath}`)
    })
    .catch(err => {
      console.error(`[Preview/${mode}/${sessionId.slice(0,8)}] ✗`, err.message)
      pendingResults.set(sessionId, {
        status:    'error',
        error:     err.message,
        logs:      err.logs || '',
        mode,
        createdAt: Date.now(),
      })
    })

  return res.json({
    mode,
    modeLabel: info.label,
    sessionId,
    status:    'starting',
    pollUrl:   `/preview/status/${sessionId}`,
    message:   info.description + '…',
  })
})

// ─── GET /preview/status/:sessionId ───────────────────────────────────────────

router.get('/status/:sessionId', parseLimiter, (req, res) => {
  const { sessionId } = req.params

  const result = pendingResults.get(sessionId)
  if (result) {
    if (result.status === 'ready') {
      return res.json({
        status:      'ready',
        mode:        result.mode,
        // Send previewPath (relative) — frontend prepends VITE_API_URL
        previewPath: result.previewPath,
        sessionId,
      })
    }
    if (result.status === 'error') {
      return res.status(500).json({
        status:    'error',
        error:     result.error,
        logs:      result.logs,
        sessionId,
      })
    }
  }

  const session = getSessionStatus(sessionId)
  if (session) {
    return res.json({
      status:    session.status,
      sessionId,
      logs:      session.logs,
    })
  }

  return res.status(404).json({
    status:    'not_found',
    sessionId,
    error:     'Session not found or expired.',
  })
})

// ─── GET /preview/serve/:sessionId/* ─────────────────────────────────────────
//
// Serves static files from the build output directory.
// Replaces the standalone HTTP server from v2.x.
// Works on Render because it uses the single exposed Express port.
//
// SPA routing: any path that doesn't resolve to a file gets index.html.

router.get('/serve/:sessionId', serveBuildFile)
router.get('/serve/:sessionId/*', serveBuildFile)

function serveBuildFile(req, res) {
  const { sessionId } = req.params

  // Look up result to find distDir
  const result  = pendingResults.get(sessionId)
  const session = getSession(sessionId)

  if (!result || result.status !== 'ready' || result.mode !== 'build') {
    return res.status(404).send('Preview not found or not ready. Try refreshing.')
  }

  const distSubDir = result.distDir || session?.distDir || 'dist'
  const sessionDir = session?.dir

  if (!sessionDir || !existsSync(sessionDir)) {
    return res.status(410).send('Preview session has expired.')
  }

  const distDir = join(sessionDir, distSubDir)
  if (!existsSync(distDir)) {
    return res.status(404).send('Build output not found.')
  }

  // Extract the requested file path from the URL
  const urlPath  = req.params[0] ? '/' + req.params[0] : '/'
  let   filePath = resolve(distDir, '.' + urlPath)

  // Security: prevent path traversal
  if (!filePath.startsWith(distDir)) {
    return res.status(403).send('Forbidden')
  }

  // If it's a directory, try index.html inside it
  try {
    if (statSync(filePath).isDirectory()) {
      filePath = join(filePath, 'index.html')
    }
  } catch {
    // Not found → SPA fallback to index.html
    filePath = join(distDir, 'index.html')
  }

  if (!existsSync(filePath)) {
    // SPA routing fallback
    filePath = join(distDir, 'index.html')
  }

  if (!existsSync(filePath)) {
    return res.status(404).send('Not found')
  }

  // Set headers that allow the iframe to load correctly from any origin
  res.set({
    'Content-Type':             getMime(filePath),
    'Access-Control-Allow-Origin': '*',
    'X-Frame-Options':          'ALLOWALL',
    'Content-Security-Policy':  "frame-ancestors *",
    'Cache-Control':            'no-store',  // no caching of preview files
  })

  createReadStream(filePath).pipe(res)
}

// ─── GET /preview/proxy/:sessionId/* ─────────────────────────────────────────
//
// Proxies requests to the internal dev server on 127.0.0.1:internalPort.
// The browser talks to https://your-backend.onrender.com/preview/proxy/:id/*
// and Express forwards to http://127.0.0.1:19XXX/* internally.
//
// Uses Node's built-in http module — no new dependencies.

router.get('/proxy/:sessionId',     proxyToDevServer)
router.get('/proxy/:sessionId/*',   proxyToDevServer)
router.post('/proxy/:sessionId',    proxyToDevServer)
router.post('/proxy/:sessionId/*',  proxyToDevServer)
router.all('/proxy/:sessionId/*',   proxyToDevServer)

function proxyToDevServer(req, res) {
  const { sessionId } = req.params

  const result  = pendingResults.get(sessionId)
  const session = getSession(sessionId)

  if (!result || result.status !== 'ready' || result.mode !== 'dev') {
    return res.status(404).send('Dev preview not found or not ready.')
  }

  const internalPort = result.internalPort || session?.port
  if (!internalPort) {
    return res.status(500).send('Dev server port not found.')
  }

  // Build the path to proxy — strip the /preview/proxy/:sessionId prefix
  const proxyPath = req.params[0] ? '/' + req.params[0] : '/'
  const query     = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''
  const fullPath  = proxyPath + query

  const options = {
    hostname: '127.0.0.1',
    port:     internalPort,
    path:     fullPath,
    method:   req.method,
    headers:  {
      ...req.headers,
      host:             `127.0.0.1:${internalPort}`,
      'x-forwarded-for': req.ip,
      'x-real-ip':       req.ip,
    },
  }

  const proxyReq = http.request(options, (proxyRes) => {
    // Forward headers — add CORS so iframe can load from any origin
    const forwardHeaders = { ...proxyRes.headers }
    forwardHeaders['access-control-allow-origin'] = '*'
    forwardHeaders['x-frame-options']              = 'ALLOWALL'
    forwardHeaders['content-security-policy']      = "frame-ancestors *"
    delete forwardHeaders['x-frame-options']  // remove if CSP frame-ancestors set

    res.writeHead(proxyRes.statusCode, forwardHeaders)
    proxyRes.pipe(res, { end: true })
  })

  proxyReq.on('error', (err) => {
    console.warn(`[Proxy] ${sessionId.slice(0,8)} → port ${internalPort}: ${err.message}`)
    if (!res.headersSent) {
      res.status(502).send(
        'Dev server not reachable. It may still be starting — please wait a moment and refresh.'
      )
    }
  })

  // Forward request body (POST requests)
  if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
    req.pipe(proxyReq, { end: true })
  } else {
    proxyReq.end()
  }
}

// ─── DELETE /preview/:sessionId ───────────────────────────────────────────────

router.delete('/:sessionId', async (req, res) => {
  const { sessionId } = req.params
  pendingResults.delete(sessionId)
  try {
    await destroySessionFull(sessionId)
    res.json({ ok: true, sessionId })
  } catch (err) {
    res.json({ ok: true, sessionId, note: err.message })
  }
})

// ─── GET /preview/sessions ────────────────────────────────────────────────────

router.get('/sessions', (req, res) => {
  res.json({ sessions: getAllSessions(), pending: pendingResults.size })
})

// ─── Helper ───────────────────────────────────────────────────────────────────

function detectTypeFromFiles(files) {
  const paths = files.map(f => f.path)
  if (paths.some(p => /\.(jsx|tsx)$/.test(p))) return 'react'
  if (paths.some(p => p.endsWith('.html')))     return 'html'
  if (paths.some(p => p.endsWith('.py')))       return 'python'
  return 'node'
}

export default router
