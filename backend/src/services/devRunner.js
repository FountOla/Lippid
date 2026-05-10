/**
 * Lippid Dev Runner  v3.0 — Render/Cloud Compatible
 *
 * CHANGE from v2.x:
 *   Dev server still starts on an INTERNAL port (19000-19999).
 *   But instead of returning http://localhost:PORT to the browser,
 *   it returns { internalPort, sessionId, mode }.
 *   Express proxies /preview/proxy/:id/* → http://127.0.0.1:internalPort/*
 *
 * This way the browser always talks to the one exposed Render PORT.
 */

import { join }    from 'path'
import { writeFileSync, existsSync, readFileSync, mkdirSync } from 'fs'
import {
  createSession,
  writeSessionFiles,
  runCommand,
  startServer,
  getSession,
  destroySessionFull,
} from './sessionManager.js'

export async function runDevPreview(sessionId, files, onProgress = () => {}) {
  try {
    onProgress({ step: 'creating',   message: 'Setting up environment…' })
    const session = await createSession(sessionId)

    onProgress({ step: 'writing',    message: 'Writing project files…' })
    writeSessionFiles(sessionId, files)

    patchPackageJson(session.dir, files)
    patchViteConfig(session.dir, files)
    patchIndexHtml(session.dir, files)
    patchMainEntry(session.dir, files)

    onProgress({ step: 'installing', message: 'Installing dependencies…' })
    session.status = 'installing'
    await runCommand(
      sessionId, 'npm',
      ['install', '--prefer-offline', '--no-audit', '--no-fund', '--loglevel=error'],
      { timeout: 180_000 }
    )

    onProgress({ step: 'starting', message: 'Starting dev server…' })
    session.status = 'starting'

    const pkg    = readPkg(session.dir)
    const port   = session.port  // internal port
    let started  = false

    // Strategy 1: Vite direct
    const hasVite = pkg.devDependencies?.vite || pkg.dependencies?.vite
    if (hasVite || (pkg.scripts?.dev || '').includes('vite')) {
      try {
        await startServer(
          sessionId,
          'npx',
          ['vite', '--port', String(port), '--host', '127.0.0.1', '--strictPort'],
          { startTimeout: 90_000, readyPattern: /Local:|localhost:\d+|➜|ready in/i }
        )
        started = true
      } catch (e) {
        getSession(sessionId)?.logs.push('[warn] vite direct: ' + e.message)
      }
    }

    // Strategy 2: npm run dev
    if (!started && pkg.scripts?.dev) {
      try {
        await startServer(
          sessionId,
          'npm',
          ['run', 'dev', '--', '--port', String(port), '--host', '127.0.0.1'],
          { startTimeout: 90_000, readyPattern: /Local:|localhost:\d+|➜|ready in|Compiled|started/i }
        )
        started = true
      } catch (e) {
        getSession(sessionId)?.logs.push('[warn] npm run dev: ' + e.message)
      }
    }

    // Strategy 3: npm start
    if (!started && pkg.scripts?.start) {
      try {
        await startServer(
          sessionId, 'npm', ['start'],
          { startTimeout: 90_000, readyPattern: /localhost:\d+|Compiled|started/i }
        )
        started = true
      } catch (e) {
        getSession(sessionId)?.logs.push('[warn] npm start: ' + e.message)
      }
    }

    if (!started) {
      const logs = getSession(sessionId)?.logs?.slice(-15)?.join('\n') || ''
      throw new Error('Dev server failed to start.\n' + logs)
    }

    onProgress({ step: 'ready', message: 'Dev server ready!' })
    console.log(`[DevRunner] Dev server on internal port ${port} for ${sessionId.slice(0,8)}`)

    // Return internalPort (not a URL) — Express proxies it
    return { internalPort: port, sessionId, mode: 'dev' }

  } catch (err) {
    const logs = getSession(sessionId)?.logs?.slice(-20)?.join('\n') || ''
    await destroySessionFull(sessionId).catch(() => {})
    const e = new Error(err.message)
    e.logs = logs
    throw e
  }
}

// ─── Scaffold patchers ────────────────────────────────────────────────────────

function readPkg(dir) {
  try { return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) } catch { return {} }
}

function patchPackageJson(dir, files) {
  const pkgPath = join(dir, 'package.json')
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
      let dirty = false
      pkg.scripts      = pkg.scripts         || {}
      pkg.devDependencies = pkg.devDependencies || {}
      pkg.dependencies    = pkg.dependencies    || {}
      if (!pkg.type) { pkg.type = 'module'; dirty = true }
      if (!pkg.scripts.dev) { pkg.scripts.dev = 'vite'; dirty = true }
      const hasReact = pkg.dependencies.react || pkg.devDependencies.react
      const hasVite  = pkg.devDependencies.vite || pkg.dependencies.vite
      if (hasReact && !hasVite) {
        pkg.devDependencies.vite = '^5.0.0'
        pkg.devDependencies['@vitejs/plugin-react'] = '^4.0.0'
        dirty = true
      }
      if (dirty) writeFileSync(pkgPath, JSON.stringify(pkg, null, 2))
    } catch {}
    return
  }
  writeFileSync(pkgPath, JSON.stringify({
    name: 'lippid-dev', version: '1.0.0', type: 'module',
    scripts: { dev: 'vite', build: 'vite build' },
    dependencies:    { react: '^18.2.0', 'react-dom': '^18.2.0' },
    devDependencies: { vite: '^5.0.0', '@vitejs/plugin-react': '^4.0.0' },
  }, null, 2))
}

function patchViteConfig(dir, files) {
  if (files.some(f => /vite\.config\.[jt]s$/.test(f.path))) return
  const cfgPath = join(dir, 'vite.config.js')
  if (existsSync(cfgPath)) return
  writeFileSync(cfgPath, `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  server:  { host: '127.0.0.1', strictPort: true },
})
`)
}

function patchIndexHtml(dir, files) {
  if (files.some(f => f.path === 'index.html')) return
  const htmlPath = join(dir, 'index.html')
  if (existsSync(htmlPath)) return
  const main = files.find(f => /^src\/main\.[jt]sx?$/.test(f.path))?.path || 'src/main.jsx'
  writeFileSync(htmlPath, `<!DOCTYPE html>
<html lang="en">
  <head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>Dev Preview</title></head>
  <body><div id="root"></div><script type="module" src="/${main}"></script></body>
</html>
`)
}

function patchMainEntry(dir, files) {
  const hasMain = files.some(f => /^(?:src\/)?main\.[jt]sx?$/.test(f.path))
  if (hasMain) return
  const appFile = files.find(f => /(?:^|\/|\\)App\.[jt]sx?$/.test(f.path))
  if (!appFile) return
  const appPath   = appFile.path.replace(/\\/g, '/')
  const appInSrc  = appPath.startsWith('src/')
  const appImport = appInSrc ? `./${appPath.replace('src/', '')}` : `../${appPath}`
  const srcDir    = join(dir, 'src')
  const mainPath  = join(srcDir, 'main.jsx')
  if (existsSync(mainPath)) return
  mkdirSync(srcDir, { recursive: true })
  writeFileSync(mainPath, `import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '${appImport}'
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode><App /></React.StrictMode>
)
`)
}
