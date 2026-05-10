/**
 * Lippid Project Type Detector
 */

/**
 * Detect project type from files
 * @param {Array} files
 * @returns {'react' | 'node' | 'html' | 'python' | 'unknown'}
 */
export function detectProjectType(files) {
  if (!files || files.length === 0) return 'unknown'

  const paths = files.map(f => f.path.toLowerCase())
  const exts = paths.map(p => p.split('.').pop())
  const allContent = files.map(f => f.content || '').join('\n')

  // React: JSX/TSX files OR React in package.json
  const hasJSX = exts.some(e => e === 'jsx' || e === 'tsx')
  const pkgFile = files.find(f => f.path === 'package.json')

  if (pkgFile) {
    try {
      const pkg = JSON.parse(pkgFile.content)
      const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies }
      if (deps.react || deps['react-dom']) return 'react'
      if (deps.next) return 'react'
      if (deps.vue) return 'unknown' // could extend later
    } catch {}
  }

  if (hasJSX) return 'react'

  // React detection from import statements
  if (allContent.includes("from 'react'") || allContent.includes('from "react"')) return 'react'

  // Python: .py files, no competing web files
  const hasPython = exts.some(e => e === 'py')
  if (hasPython) return 'python'

  // HTML: index.html or multiple HTML files
  const hasHTML = paths.some(p => p.endsWith('.html'))
  if (hasHTML) return 'html'

  // Node.js: index.js / server.js / express usage / package.json
  const nodeEntries = ['index.js', 'server.js', 'app.js', 'index.ts', 'server.ts', 'main.js']
  if (nodeEntries.some(e => paths.includes(e))) return 'node'
  if (pkgFile) return 'node'
  if (exts.some(e => e === 'js' || e === 'ts')) return 'node'

  return 'unknown'
}
