/**
 * Lippid Smart Mode — Client-Side Auto-Fix Engine
 * Fixes indentation, generates missing files, normalizes structure
 * ⚠️ Does NOT execute any code
 */

/**
 * Run Smart Mode on parsed files
 * @param {Array} files - parsed files
 * @param {string} projectType
 * @returns {{ files: Array, warnings: Array, added: Array }}
 */
export function runSmartModeClient(files, projectType) {
  const warnings = []
  const added = []

  // 1. Fix indentation
  let processed = files.map(file => ({
    ...file,
    content: fixIndentation(file.content, file.extension),
  }))

  // 2. Normalize line endings
  processed = processed.map(file => ({
    ...file,
    content: file.content.replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
  }))

  // 3. Trim trailing whitespace per line
  processed = processed.map(file => ({
    ...file,
    content: file.content
      .split('\n')
      .map(line => line.trimEnd())
      .join('\n'),
    size: new Blob([file.content]).size,
  }))

  const paths = processed.map(f => f.path)

  // 4. Generate missing files based on project type
  if (projectType === 'react' || projectType === 'node') {
    if (!paths.some(p => p === 'package.json' || p.endsWith('/package.json'))) {
      const pkgContent = generatePackageJson(projectType, processed)
      processed.push({
        path: 'package.json',
        content: pkgContent,
        extension: 'json',
        language: 'json',
        size: new Blob([pkgContent]).size,
        generated: true,
      })
      added.push('package.json')
      warnings.push('Smart Mode: Generated missing package.json')
    }
  }

  if (projectType === 'html') {
    if (!paths.some(p => p === 'index.html' || p.endsWith('/index.html'))) {
      const htmlContent = generateIndexHtml(processed)
      processed.push({
        path: 'index.html',
        content: htmlContent,
        extension: 'html',
        language: 'html',
        size: new Blob([htmlContent]).size,
        generated: true,
      })
      added.push('index.html')
      warnings.push('Smart Mode: Generated missing index.html')
    }
  }

  if (projectType === 'python') {
    if (!paths.some(p => p === 'requirements.txt')) {
      const reqs = detectPythonRequirements(processed)
      if (reqs.length > 0) {
        const reqContent = reqs.join('\n')
        processed.push({
          path: 'requirements.txt',
          content: reqContent,
          extension: 'txt',
          language: 'text',
          size: new Blob([reqContent]).size,
          generated: true,
        })
        added.push('requirements.txt')
        warnings.push('Smart Mode: Generated requirements.txt')
      }
    }
  }

  // 5. Add .gitignore if missing
  if (!paths.some(p => p === '.gitignore')) {
    const gitignore = generateGitignore(projectType)
    processed.push({
      path: '.gitignore',
      content: gitignore,
      extension: 'gitignore',
      language: 'text',
      size: new Blob([gitignore]).size,
      generated: true,
    })
    added.push('.gitignore')
  }

  return { files: processed, warnings, added }
}

// ─── Fix Indentation ────────────────────────────────────────────────────

function fixIndentation(content, ext) {
  if (!content) return content

  // Detect current indentation style
  const lines = content.split('\n')
  const tabLines = lines.filter(l => l.startsWith('\t')).length
  const spaceLines = lines.filter(l => l.startsWith('  ')).length

  // If file uses tabs, convert to 2 spaces for JS/JSX/TS/TSX/JSON
  if (tabLines > spaceLines && ['js', 'jsx', 'ts', 'tsx', 'json', 'css'].includes(ext)) {
    return content.replace(/\t/g, '  ')
  }

  return content
}

// ─── File Generators ───────────────────────────────────────────────────

function generatePackageJson(projectType, files) {
  const name = detectNameFromFiles(files)

  const base = {
    name,
    version: '1.0.0',
    description: `${name} — built with Lippid Smart Builder`,
  }

  if (projectType === 'react') {
    return JSON.stringify({
      ...base,
      type: 'module',
      scripts: {
        dev: 'vite',
        build: 'vite build',
        preview: 'vite preview',
      },
      dependencies: { react: '^18.2.0', 'react-dom': '^18.2.0' },
      devDependencies: { vite: '^5.0.0', '@vitejs/plugin-react': '^4.0.0' },
    }, null, 2)
  }

  if (projectType === 'node') {
    const hasExpress = files.some(f =>
      f.content.includes("require('express')") || f.content.includes('from "express"')
    )
    return JSON.stringify({
      ...base,
      main: 'index.js',
      scripts: { start: 'node index.js', dev: 'nodemon index.js' },
      dependencies: hasExpress ? { express: '^4.18.2' } : {},
    }, null, 2)
  }

  return JSON.stringify({ ...base, scripts: { start: 'node index.js' } }, null, 2)
}

function generateIndexHtml(files) {
  const cssFiles = files.filter(f => f.path.endsWith('.css'))
  const jsFiles = files.filter(f => f.path.endsWith('.js') && !f.path.endsWith('.config.js'))
  const title = detectNameFromFiles(files)

  const cssLinks = cssFiles.map(f => `  <link rel="stylesheet" href="${f.path}">`).join('\n')
  const jsScripts = jsFiles.map(f => `  <script src="${f.path}"></script>`).join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
${cssLinks}
</head>
<body>

${jsScripts}
</body>
</html>`
}

function generateGitignore(projectType) {
  const base = ['# Lippid Smart Builder', '.DS_Store', 'Thumbs.db', '*.log', '.env', '.env.*', '!.env.example']

  if (projectType === 'react' || projectType === 'node') {
    base.push('node_modules/', 'dist/', 'build/', '.cache/', 'coverage/')
  }
  if (projectType === 'python') {
    base.push('__pycache__/', '*.pyc', '*.pyo', 'venv/', '.venv/', '*.egg-info/', 'dist/')
  }

  return base.join('\n')
}

function detectPythonRequirements(files) {
  const common = {
    flask: 'flask',
    django: 'django',
    fastapi: 'fastapi',
    requests: 'requests',
    pandas: 'pandas',
    numpy: 'numpy',
    sqlalchemy: 'sqlalchemy',
    pytest: 'pytest',
    uvicorn: 'uvicorn',
  }

  const found = new Set()
  for (const file of files) {
    if (!file.path.endsWith('.py')) continue
    for (const [keyword, pkg] of Object.entries(common)) {
      if (file.content.includes(`import ${keyword}`) || file.content.includes(`from ${keyword}`)) {
        found.add(pkg)
      }
    }
  }
  return Array.from(found)
}

function detectNameFromFiles(files) {
  const htmlFile = files.find(f => f.path.endsWith('.html'))
  if (htmlFile) {
    const m = htmlFile.content.match(/<title[^>]*>([^<]+)<\/title>/i)
    if (m) return m[1].trim().toLowerCase().replace(/\s+/g, '-')
  }
  return 'my-project'
}
