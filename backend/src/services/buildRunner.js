/**
 * Lippid Build Runner  v3.0 — Render/Cloud Compatible
 *
 * CHANGE from v2.x:
 *   No longer calls serveStatic() to start a standalone HTTP server.
 *   The built dist/ directory is served by Express via /preview/serve/:id/*
 *   so it goes through the single exposed PORT, not a random internal port.
 *
 * Returns { distDir, sessionId, mode } instead of { url, sessionId, mode }.
 * The preview.route.js converts this into a /preview/serve/:id path for the browser.
 */

import { join }    from 'path'
import { writeFileSync, existsSync, readFileSync, mkdirSync } from 'fs'
import {
  createSession,
  writeSessionFiles,
  runCommand,
  getSession,
  destroySessionFull,
} from './sessionManager.js'

export async function runBuildPreview(sessionId, files, onProgress = () => {}) {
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

    onProgress({ step: 'building',   message: 'Building project…' })
    session.status = 'building'

    let built = false
    const pkg  = readPkg(session.dir)

    if (pkg.scripts?.build) {
      try {
        await runCommand(sessionId, 'npm', ['run', 'build'], { timeout: 120_000 })
        built = true
      } catch (e) {
        getSession(sessionId)?.logs.push('[warn] npm run build failed: ' + e.message)
      }
    }

    if (!built) {
      try {
        await runCommand(sessionId, 'npx', ['vite', 'build', '--logLevel=warn'], { timeout: 120_000 })
        built = true
      } catch (e) {
        getSession(sessionId)?.logs.push('[warn] vite build fallback failed: ' + e.message)
      }
    }

    if (!built) {
      const logs = getSession(sessionId)?.logs?.slice(-20)?.join('\n') || ''
      throw new Error('Build failed.\n' + logs)
    }

    const outDir = findOutDir(session.dir)
    if (!outDir) {
      throw new Error('No output directory found after build (tried: dist, build, out)')
    }

    session.status  = 'running'
    session.distDir = outDir   // store so route can serve files

    onProgress({ step: 'ready', message: 'Build preview ready!' })
    console.log(`[BuildRunner] Built → ${session.dir}/${outDir}`)

    // Return distDir (not a URL) — Express route handles serving
    return { distDir: outDir, sessionId, mode: 'build' }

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
      pkg.scripts      = pkg.scripts      || {}
      pkg.dependencies = pkg.dependencies || {}
      pkg.devDependencies = pkg.devDependencies || {}
      if (!pkg.type) { pkg.type = 'module'; dirty = true }
      if (!pkg.scripts.build) { pkg.scripts.build = 'vite build'; dirty = true }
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
    name: 'lippid-preview', version: '1.0.0', type: 'module',
    scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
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
  build:   { outDir: 'dist', emptyOutDir: true },
  server:  { host: true },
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
  <head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>Preview</title></head>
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

function findOutDir(dir) {
  for (const d of ['dist', 'build', 'out', '.output/public']) {
    if (existsSync(join(dir, d, 'index.html'))) return d
  }
  return null
}
