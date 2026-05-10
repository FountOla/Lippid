/**
 * Lippid Preview Mode Detector
 *
 * Determines the best preview strategy for a given set of files:
 *
 *  ⚡ instant  — CodePen-style, no install needed (HTML/CSS/JSX + React CDN)
 *  🔨 build    — npm install + vite build + serve static dist/
 *  🚀 dev      — npm install + npm run dev (full dev server, for backends etc.)
 */

/**
 * @param {Array<{path:string, content:string}>} files
 * @returns {'instant' | 'build' | 'dev'}
 */
export function detectPreviewMode(files) {
  const paths    = files.map(f => f.path)
  const pathSet  = new Set(paths)
  const allCode  = files.map(f => f.content || '').join('\n')

  const pkgFile  = files.find(f => f.path === 'package.json')
  const hasPkg   = !!pkgFile

  // ── No package.json → instant CodePen mode ──────────────────────────────
  if (!hasPkg) return 'instant'

  // ── Parse package.json ───────────────────────────────────────────────────
  let pkg = {}
  try { pkg = JSON.parse(pkgFile.content || '{}') } catch {}
  const deps    = { ...pkg.dependencies, ...pkg.devDependencies }
  const scripts = pkg.scripts || {}

  // ── Signals for DEV mode (needs running server) ──────────────────────────
  const hasBackend = paths.some(p =>
    p.startsWith('backend/') ||
    p.startsWith('server/') ||
    p === 'server.js' ||
    p === 'index.js' ||
    p === 'app.js'
  )
  const hasExpress   = !!(deps.express || deps.fastify || deps.koa || deps.hapi)
  const hasNextJs    = !!(deps.next)
  const hasNuxt      = !!(deps.nuxt)
  const hasRemix     = !!(deps['@remix-run/react'] || deps['@remix-run/node'])
  const hasSSR       = hasNextJs || hasNuxt || hasRemix
  const isMonorepo   = paths.some(p => p.startsWith('packages/') || p.startsWith('apps/'))
  const devScript    = scripts.dev || scripts.start || ''
  const devIsServer  = /node\s|server\s|express\s|fastify\s/.test(devScript)

  if (hasBackend || hasExpress || hasSSR || isMonorepo || devIsServer) {
    return 'dev'
  }

  // ── Signals for BUILD mode (static frontend) ─────────────────────────────
  const hasReact  = !!(deps.react || deps['react-dom'])
  const hasVite   = !!(deps.vite || deps['@vitejs/plugin-react'] || deps['@vitejs/plugin-vue'])
  const hasVue    = !!(deps.vue)
  const hasSvelte = !!(deps.svelte)
  const hasWebpack = !!(deps.webpack || deps['react-scripts'])
  const hasBuildScript = !!(scripts.build)

  if (hasReact || hasVite || hasVue || hasSvelte || hasWebpack || hasBuildScript) {
    return 'build'
  }

  // ── Pure Node project with only dev/start script → dev ───────────────────
  if (scripts.dev || scripts.start) return 'dev'

  // ── Fallback: if there are JSX/TSX files but no package.json deps ─────────
  const hasJSX = paths.some(p => /\.(jsx|tsx)$/.test(p))
  if (hasJSX) return 'instant'

  return 'build'
}

/**
 * Returns display metadata for a given mode
 */
export function getModeInfo(mode) {
  const map = {
    instant: { label: '⚡ Instant Preview', color: '#10b981', description: 'CodePen-style · no install needed' },
    build:   { label: '🔨 Build Preview',   color: '#3b82f6', description: 'npm install → vite build → serve' },
    dev:     { label: '🚀 Dev Server',       color: '#8b5cf6', description: 'npm install → npm run dev' },
  }
  return map[mode] || map.instant
}
