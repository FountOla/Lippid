/**
 * Lippid Preview Client
 * Generates in-browser previews for different project types
 */

import { buildReactPreview } from './reactPreviewEngine.js'

/**
 * Generate preview content based on project type
 * @param {Array} files
 * @param {string} projectType - 'html' | 'react' | 'node' | 'python' | 'unknown'
 * @returns {{ type: string, content: string, message?: string }}
 */
export function generatePreview(files, projectType) {
  switch (projectType) {
    case 'html':
      return generateHTMLPreview(files)
    case 'react':
      return generateReactPreview(files)
    case 'node':
      return generateNodePreview(files)
    case 'python':
      return generatePythonPreview(files)
    default:
      return generateFileTreePreview(files)
  }
}

/**
 * HTML/CSS/JS preview using iframe srcDoc
 */
function generateHTMLPreview(files) {
  const htmlFile = files.find(f =>
    f.path === 'index.html' || f.path.endsWith('/index.html') ||
    (f.path.endsWith('.html') && !f.path.includes('node_modules'))
  )
  const cssFiles = files.filter(f => f.path.endsWith('.css'))
  const jsFiles = files.filter(f =>
    (f.path.endsWith('.js') || f.path.endsWith('.mjs')) &&
    !f.path.includes('node_modules') &&
    !f.path.endsWith('.config.js')
  )

  if (!htmlFile) {
    // Build a synthetic HTML page from available files
    const css = cssFiles.map(f => `<style>/* ${f.path} */\n${f.content}</style>`).join('\n')
    const js = jsFiles.map(f => `<script>/* ${f.path} */\n${f.content}</script>`).join('\n')
    const content = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Lippid Preview</title>
  ${css}
  <style>
    body { font-family: system-ui, sans-serif; padding: 2rem; background: #fff; }
    .notice { border: 1px dashed #ccc; padding: 1rem; border-radius: 8px; color: #666; font-size: 14px; }
  </style>
</head>
<body>
  <div class="notice">⚠️ No index.html found — showing available styles/scripts</div>
  ${js}
</body>
</html>`
    return { type: 'iframe', content }
  }

  // Inline CSS and JS into the HTML
  let html = htmlFile.content

  // Replace link tags with inline styles
  for (const css of cssFiles) {
    const fileName = css.path.split('/').pop()
    html = html.replace(
      new RegExp(`<link[^>]+href=["'][./]*${escapeRegex(fileName)}["'][^>]*>`, 'gi'),
      `<style>/* ${css.path} */\n${css.content}</style>`
    )
  }

  // Replace script src tags with inline scripts
  for (const js of jsFiles) {
    const fileName = js.path.split('/').pop()
    html = html.replace(
      new RegExp(`<script[^>]+src=["'][./]*${escapeRegex(fileName)}["'][^>]*></script>`, 'gi'),
      `<script>/* ${js.path} */\n${js.content}</script>`
    )
  }

  return { type: 'iframe', content: html }
}

/**
 * React Preview — delegates to the Master Preview Engine v3.0
 * Single-block CodePen-style: all JSX in one Babel script tag
 * See: ./reactPreviewEngine.js
 */
function generateReactPreview(files) {
  try {
    return buildReactPreview(files)
  } catch (err) {
    console.warn('[Preview] React engine error:', err.message)
    return { type: 'iframe', simplified: true, fallback: true, content: generateFileTreePreview(files).content }
  }
}

/**
 * Node.js preview - show structure and entry point
 */
function generateNodePreview(files) {
  const indexFile = files.find(f => f.path === 'index.js' || f.path === 'server.js' || f.path === 'app.js')
  const fileList = files.map(f =>
    `<div class="file-item">
      <span>${getFileIcon(f.path)}</span>
      <span class="path">${f.path}</span>
    </div>`
  ).join('')

  const entryContent = indexFile
    ? `<pre class="code">${escapeHtml(indexFile.content.substring(0, 500))}${indexFile.content.length > 500 ? '\n...' : ''}</pre>`
    : '<p style="color:#4a5568">No entry file found</p>'

  const content = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'JetBrains Mono', monospace; background: #0a0a0a; color: #e2e8f0; padding: 1.5rem; font-size: 13px; }
    .header { display: flex; align-items: center; gap: 10px; margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid #1f2937; }
    .badge { background: #10b98115; color: #34d399; border: 1px solid #10b98130; padding: 3px 10px; border-radius: 100px; font-size: 10px; }
    .section { margin-bottom: 1.5rem; }
    .section-title { color: #4a5568; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 8px; }
    .file-item { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px solid #111318; }
    .path { color: #8b99b0; }
    .code { background: #0f0f0f; border: 1px solid #1f2937; border-radius: 8px; padding: 12px; color: #8b99b0; font-size: 11px; line-height: 1.6; overflow-x: auto; white-space: pre-wrap; }
    .notice { background: #10b98110; border: 1px solid #10b98130; border-radius: 8px; padding: 1rem; color: #34d399; margin-bottom: 1.5rem; font-size: 12px; }
  </style>
</head>
<body>
  <div class="header">
    <strong style="color:#10b981;font-size:16px">⬡</strong>
    <strong>Node.js Project</strong>
    <span class="badge">Node.js</span>
  </div>
  <div class="notice">
    Node.js server-side preview not available in browser.<br>
    After download: <code>npm install && node ${indexFile?.path || 'index.js'}</code>
  </div>
  ${indexFile ? `<div class="section">
    <div class="section-title">Entry Point: ${indexFile.path}</div>
    ${entryContent}
  </div>` : ''}
  <div class="section">
    <div class="section-title">Files (${files.length})</div>
    ${fileList}
  </div>
</body>
</html>`

  return { type: 'iframe', content }
}

/**
 * Python preview
 */
function generatePythonPreview(files) {
  const mainFile = files.find(f => f.path === 'main.py' || f.path === 'app.py' || f.path.endsWith('.py'))
  const fileList = files.map(f =>
    `<div class="fi"><span>${getFileIcon(f.path)}</span><span>${f.path}</span></div>`
  ).join('')

  const content = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'JetBrains Mono', monospace; background: #0a0a0a; color: #e2e8f0; padding: 1.5rem; font-size: 13px; }
    .header { display: flex; align-items: center; gap: 10px; margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid #1f2937; }
    .badge { background: #f59e0b15; color: #fbbf24; border: 1px solid #f59e0b30; padding: 3px 10px; border-radius: 100px; font-size: 10px; }
    .section { margin-bottom: 1.5rem; }
    .st { color: #4a5568; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 8px; }
    .fi { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px solid #111318; color: #8b99b0; }
    .code { background: #0f0f0f; border: 1px solid #1f2937; border-radius: 8px; padding: 12px; color: #8b99b0; font-size: 11px; line-height: 1.6; white-space: pre-wrap; overflow-x: auto; }
    .notice { background: #f59e0b10; border: 1px solid #f59e0b30; border-radius: 8px; padding: 1rem; color: #fbbf24; margin-bottom: 1.5rem; font-size: 12px; }
  </style>
</head>
<body>
  <div class="header">
    <strong style="color:#f59e0b;font-size:16px">🐍</strong>
    <strong>Python Project</strong>
    <span class="badge">Python</span>
  </div>
  <div class="notice">Python execution not supported in browser preview.<br>After download: <code>python ${mainFile?.path || 'main.py'}</code></div>
  ${mainFile ? `<div class="section">
    <div class="st">Entry: ${mainFile.path}</div>
    <pre class="code">${escapeHtml(mainFile.content.substring(0, 600))}</pre>
  </div>` : ''}
  <div class="section"><div class="st">Files</div>${fileList}</div>
</body>
</html>`

  return { type: 'iframe', content }
}

/**
 * Generic file tree preview fallback
 */
function generateFileTreePreview(files) {
  const fileList = files.map(f =>
    `<div class="fi">
      <span class="icon">${getFileIcon(f.path)}</span>
      <span class="path">${f.path}</span>
      <span class="size">${formatBytes(f.size || 0)}</span>
    </div>`
  ).join('')

  const content = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'JetBrains Mono', monospace; background: #0a0a0a; color: #e2e8f0; padding: 1.5rem; font-size: 13px; }
    .header { margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid #1f2937; color: #3b82f6; font-size: 14px; font-weight: 600; }
    .fi { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px solid #0f1117; }
    .icon { color: #4a5568; width: 16px; }
    .path { flex: 1; color: #8b99b0; }
    .size { color: #374151; font-size: 11px; }
  </style>
</head>
<body>
  <div class="header">📁 Project Files (${files.length})</div>
  ${fileList}
</body>
</html>`

  return { type: 'iframe', content }
}

// Helpers
function getFileIcon(path) {
  const ext = path.split('.').pop()?.toLowerCase()
  const icons = {
    jsx: '⚛', tsx: '⚛', js: '⬡', ts: '⬡', py: '🐍',
    html: '◻', css: '◼', json: '{}', md: '📝',
    env: '🔒', sh: '⚙', yml: '⚙', yaml: '⚙', svg: '◈',
  }
  return icons[ext] || '📄'
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes}B`
  return `${(bytes / 1024).toFixed(1)}KB`
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
