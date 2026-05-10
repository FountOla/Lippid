/**
 * Lippid Session Manager  v3.0 — Render/Cloud Compatible
 *
 * BREAKING CHANGE from v2.x:
 *   Previously returned url: `http://localhost:${port}` to the browser.
 *   That only works when the backend runs on the same machine as the browser.
 *   On Render (and any cloud host), the backend and browser are on different
 *   machines — localhost ports are never reachable from the browser.
 *
 * FIX: Sessions no longer own their own HTTP server or port.
 *   Build previews → files served via Express route /preview/serve/:sessionId/*
 *   Dev previews   → requests proxied via Express route /preview/proxy/:sessionId/*
 *   Both routes live inside the single Express server on the one exposed PORT.
 *
 * What this file still manages:
 *   - Isolated temp directories per session (/tmp/lippid-sessions/session-X)
 *   - Child process lifecycle (npm install, vite build, vite dev)
 *   - Log buffering for polling
 *   - TTL-based auto-cleanup of dirs and processes
 *   - Internal port allocation (19000-19999) for dev servers (internal-only)
 */

import { mkdirSync, writeFileSync, rmSync, existsSync } from 'fs'
import { dirname, join }   from 'path'
import { spawn }           from 'child_process'
import { tmpdir }          from 'os'
import { createServer }    from 'net'

// ─── Config ───────────────────────────────────────────────────────────────────

const SESSIONS_DIR   = join(tmpdir(), 'lippid-sessions')
const NPM_CACHE_DIR  = join(tmpdir(), 'lippid-npm-cache')
const SESSION_TTL_MS = 10 * 60 * 1000  // 10 min
const PORT_MIN       = 19000
const PORT_MAX       = 19999
const MAX_SESSIONS   = 20

const sessions  = new Map()
const usedPorts = new Set()

try { mkdirSync(SESSIONS_DIR,  { recursive: true }) } catch {}
try { mkdirSync(NPM_CACHE_DIR, { recursive: true }) } catch {}

// ─── Port allocation (internal only — dev servers bind here) ─────────────────

async function getFreePort() {
  for (let port = PORT_MIN; port <= PORT_MAX; port++) {
    if (usedPorts.has(port)) continue
    if (await isPortFree(port)) return port
  }
  throw new Error(`No free internal preview ports (${PORT_MIN}–${PORT_MAX})`)
}

function isPortFree(port) {
  return new Promise(resolve => {
    const srv = createServer()
    srv.once('error', () => resolve(false))
    srv.once('listening', () => { srv.close(); resolve(true) })
    srv.listen(port, '127.0.0.1')
  })
}

// ─── Session CRUD ─────────────────────────────────────────────────────────────

/**
 * Create a new session.
 * @returns session object with { id, dir, port, status, logs }
 * Note: session.port is an INTERNAL port for dev server binding.
 *       It is never exposed directly to the browser.
 */
export async function createSession(sessionId) {
  if (sessions.size >= MAX_SESSIONS) {
    const oldest = [...sessions.entries()]
      .sort((a, b) => a[1].createdAt - b[1].createdAt)[0]
    if (oldest) await destroySessionFull(oldest[0]).catch(() => {})
  }

  const dir  = join(SESSIONS_DIR, `session-${sessionId}`)
  const port = await getFreePort()

  mkdirSync(dir, { recursive: true })
  usedPorts.add(port)

  const session = {
    id:         sessionId,
    dir,
    port,          // internal only — dev server listens here
    createdAt:  Date.now(),
    process:    null,
    status:     'created',
    logs:       [],
    // No httpServer here — Express handles file serving now
  }

  sessions.set(sessionId, session)
  console.log(`[Session] Created ${sessionId.slice(0,8)} internalPort=${port}`)
  return session
}

export function getSession(sessionId) {
  return sessions.get(sessionId) || null
}

export async function destroySessionFull(sessionId) {
  const session = sessions.get(sessionId)
  if (!session) return

  if (session.process && !session.process.killed) {
    try { session.process.kill('SIGTERM') } catch {}
    await sleep(300)
    try { if (!session.process.killed) session.process.kill('SIGKILL') } catch {}
  }

  usedPorts.delete(session.port)

  try {
    if (existsSync(session.dir)) {
      rmSync(session.dir, { recursive: true, force: true })
    }
  } catch (e) {
    console.warn(`[Session] rm failed for ${sessionId.slice(0,8)}: ${e.message}`)
  }

  sessions.delete(sessionId)
  console.log(`[Session] Destroyed ${sessionId.slice(0,8)}`)
}

// ─── File writing ─────────────────────────────────────────────────────────────

export function writeSessionFiles(sessionId, files) {
  const session = sessions.get(sessionId)
  if (!session) throw new Error(`Session ${sessionId} not found`)

  for (const file of files) {
    const safePath = (file.path || '')
      .replace(/\\/g, '/')
      .replace(/\.\.\//g, '')
      .replace(/^\/+/, '')
      .trim()

    if (!safePath) continue

    const fullPath = join(session.dir, safePath)
    if (!fullPath.startsWith(session.dir)) continue

    mkdirSync(dirname(fullPath), { recursive: true })
    writeFileSync(fullPath, file.content || '', 'utf8')
  }

  console.log(`[Session] Wrote ${files.length} files → ${sessionId.slice(0,8)}`)
}

// ─── npm environment ──────────────────────────────────────────────────────────

function getNpmEnv(sessionDir) {
  return {
    ...process.env,
    npm_config_cache:            NPM_CACHE_DIR,
    npm_config_yes:              'true',
    npm_config_fund:             'false',
    npm_config_audit:            'false',
    npm_config_update_notifier:  'false',
    CI:                          'true',
    NODE_ENV:                    'development',
  }
}

// ─── Command execution ────────────────────────────────────────────────────────

/**
 * Run a command to completion (npm install, vite build).
 * shell:true fixes npm/npx ENOENT on all platforms.
 */
export function runCommand(sessionId, command, args = [], opts = {}) {
  return new Promise((resolve, reject) => {
    const session = sessions.get(sessionId)
    if (!session) return reject(new Error(`Session ${sessionId} not found`))

    const { timeout = 120_000 } = opts
    const cmdStr = [command, ...args].join(' ')

    const child = spawn(cmdStr, [], {
      cwd:   session.dir,
      env:   getNpmEnv(session.dir),
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    session.process = child

    const appendLog = line => {
      session.logs.push(line)
      if (session.logs.length > 500) session.logs.shift()
    }

    child.stdout.on('data', d => d.toString().split('\n').filter(Boolean).forEach(appendLog))
    child.stderr.on('data', d => d.toString().split('\n').filter(Boolean).forEach(appendLog))

    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch {}
      reject(new Error(`"${command}" timed out after ${timeout / 1000}s`))
    }, timeout)

    child.on('close', code => {
      clearTimeout(timer)
      session.process = null
      if (code === 0 || code === null) {
        resolve({ code, logs: session.logs.slice(-10) })
      } else {
        const err = new Error(`"${command}" exited with code ${code}`)
        err.logs  = session.logs.slice(-20).join('\n')
        reject(err)
      }
    })

    child.on('error', err => { clearTimeout(timer); reject(err) })
  })
}

/**
 * Start a long-running dev server (does NOT wait for exit).
 * Binds to an internal port — requests proxied by Express.
 */
export function startServer(sessionId, command, args = [], opts = {}) {
  return new Promise((resolve, reject) => {
    const session = sessions.get(sessionId)
    if (!session) return reject(new Error(`Session ${sessionId} not found`))

    const { startTimeout = 90_000, readyPattern } = opts
    const cmdStr = [command, ...args].join(' ')

    const child = spawn(cmdStr, [], {
      cwd:   session.dir,
      env:   {
        ...getNpmEnv(session.dir),
        PORT:      String(session.port),
        VITE_PORT: String(session.port),
        HOST:      '127.0.0.1',   // bind internally only
      },
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    session.process = child
    session.status  = 'starting'

    let resolved = false

    const onLine = line => {
      session.logs.push(line)
      if (session.logs.length > 500) session.logs.shift()

      if (!resolved) {
        const ready =
          (readyPattern && readyPattern.test(line)) ||
          line.includes('localhost:' + session.port) ||
          line.includes('Local:') ||
          line.includes('ready in') ||
          line.includes('➜') ||
          line.includes('listening on') ||
          line.includes('Server running') ||
          line.includes('started server')

        if (ready) {
          resolved = true
          session.status = 'running'
          resolve(session)
        }
      }
    }

    child.stdout.on('data', d => d.toString().split('\n').filter(Boolean).forEach(onLine))
    child.stderr.on('data', d => d.toString().split('\n').filter(Boolean).forEach(onLine))

    child.on('close', code => {
      if (!resolved) {
        reject(new Error(`Server exited (code ${code})\n${session.logs.slice(-10).join('\n')}`))
      }
    })

    child.on('error', err => { if (!resolved) { resolved = true; reject(err) } })

    // Backup: port poll
    const deadline = Date.now() + startTimeout
    const poll = setInterval(async () => {
      if (resolved) { clearInterval(poll); return }
      if (Date.now() > deadline) {
        clearInterval(poll)
        if (!resolved) {
          resolved = true
          reject(new Error(`Server not ready after ${startTimeout / 1000}s\n${session.logs.slice(-10).join('\n')}`))
        }
        return
      }
      const portBusy = !(await isPortFree(session.port).catch(() => true))
      if (portBusy && !resolved) {
        clearInterval(poll)
        resolved = true
        session.status = 'running'
        resolve(session)
      }
    }, 800)
  })
}

// ─── Auto-cleanup ─────────────────────────────────────────────────────────────

async function cleanupExpired() {
  const now = Date.now()
  const expired = [...sessions.entries()]
    .filter(([, s]) => now - s.createdAt > SESSION_TTL_MS)
  for (const [id] of expired) {
    console.log(`[Session] TTL expired: ${id.slice(0,8)}`)
    await destroySessionFull(id).catch(() => {})
  }
}

setInterval(cleanupExpired, 5 * 60 * 1000).unref()

// ─── Status exports ───────────────────────────────────────────────────────────

export function getSessionStatus(sessionId) {
  const s = sessions.get(sessionId)
  if (!s) return null
  return {
    id:         s.id,
    status:     s.status,
    port:       s.port,
    dir:        s.dir,
    createdAt:  s.createdAt,
    logs:       s.logs.slice(-20),
  }
}

export function getAllSessions() {
  return [...sessions.values()].map(s => ({
    id: s.id, status: s.status, port: s.port, createdAt: s.createdAt,
  }))
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }
