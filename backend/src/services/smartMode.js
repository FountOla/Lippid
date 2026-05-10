/**
 * Lippid Smart Mode Service (Backend)
 * Auto-fixes indentation, generates missing files, normalizes structure
 * ⚠️ NEVER executes user code
 */

import { detectProjectType } from './projectDetect.js'

export function runSmartMode(files, projectType) {
  const warnings = []
  const added = []
  const type = projectType || detectProjectType(files)

  // 1. Fix indentation + normalize line endings
  let processed = files.map(file => ({
    ...file,
    content: normalizeContent(file.content, file.extension),
  }))

  // 2. Re-calculate sizes
  processed = processed.map(f => ({
    ...f,
    size: Buffer.byteLength(f.content, 'utf8'),
  }))

  const paths = processed.map(f => f.path)

  // 3. Generate missing required files
  if (['react', 'node'].includes(type)) {
    if (!paths.some(p => p === 'package.json')) {
      const content = generatePackageJson(type, processed)
      processed.push(makeFile('package.json', content, 'json'))
      added.push('package.json')
      warnings.push('Smart Mode: Generated package.json')
    }
  }

  if (type === 'react') {
    if (!paths.some(p => p === 'vite.config.js' || p === 'vite.config.ts')) {
      const viteConfig = `import { defineConfig } from 'vite'\nimport react from '@vitejs/plugin-react'\n\nexport default defineConfig({\n  plugins: [react()],\n})\n`
      processed.push(makeFile('vite.config.js', viteConfig, 'js'))
      added.push('vite.config.js')
      warnings.push('Smart Mode: Generated vite.config.js')
    }

    if (!paths.some(p => p === 'index.html')) {
      const html = generateReactIndexHtml()
      processed.push(makeFile('index.html', html, 'html'))
      added.push('index.html')
      warnings.push('Smart Mode: Generated index.html for React')
    }
  }

  if (type === 'html' && !paths.some(p => p === 'index.html' || p.endsWith('/index.html'))) {
    const html = generateIndexHtml(processed)
    processed.push(makeFile('index.html', html, 'html'))
    added.push('index.html')
    warnings.push('Smart Mode: Generated index.html')
  }

  if (type === 'python') {
    const reqs = detectPythonDeps(processed)
    if (reqs.length > 0 && !paths.some(p => p === 'requirements.txt')) {
      processed.push(makeFile('requirements.txt', reqs.join('\n'), 'txt'))
      added.push('requirements.txt')
      warnings.push('Smart Mode: Generated requirements.txt')
    }
  }

  // 4. Add .gitignore
  if (!paths.some(p => p === '.gitignore')) {
    const gi = generateGitignore(type)
    processed.push(makeFile('.gitignore', gi, 'gitignore'))
    added.push('.gitignore')
  }

  // 5. Add README.md
  if (!paths.some(p => p.toLowerCase() === 'readme.md')) {
    const name = detectName(processed)
    const readme = generateReadme(name, type, processed)
    processed.push(makeFile('README.md', readme, 'md'))
    added.push('README.md')
  }

  return { files: processed, warnings, added, projectType: type }
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function normalizeContent(content, ext) {
  if (!content) return ''
  let out = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

  // Convert tabs to 2 spaces for JS family
  if (['js', 'jsx', 'ts', 'tsx', 'json', 'css'].includes(ext)) {
    out = out.replace(/\t/g, '  ')
  }

  // Trim trailing whitespace per line
  out = out.split('\n').map(l => l.trimEnd()).join('\n')

  // Ensure single trailing newline
  out = out.trimEnd() + '\n'

  return out
}

function makeFile(path, content, ext) {
  return {
    path,
    content,
    extension: ext,
    language: detectLanguage(ext),
    size: Buffer.byteLength(content, 'utf8'),
    generated: true,
  }
}

function detectLanguage(ext) {
  const m = { js: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx', py: 'python',
    html: 'html', css: 'css', json: 'json', md: 'markdown', txt: 'text', sh: 'shell' }
  return m[ext] || 'text'
}

function detectName(files) {
  const pkg = files.find(f => f.path === 'package.json')
  if (pkg) {
    try { return JSON.parse(pkg.content).name || 'my-project' } catch {}
  }
  return 'my-project'
}

function generatePackageJson(type, files) {
  const name = detectName(files)
  if (type === 'react') {
    return JSON.stringify({
      name, version: '1.0.0', type: 'module',
      scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
      dependencies: { react: '^18.2.0', 'react-dom': '^18.2.0' },
      devDependencies: { vite: '^5.0.0', '@vitejs/plugin-react': '^4.0.0' },
    }, null, 2)
  }
  return JSON.stringify({
    name, version: '1.0.0', main: 'index.js',
    scripts: { start: 'node index.js', dev: 'nodemon index.js' },
    dependencies: {},
  }, null, 2)
}

function generateReactIndexHtml() {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>React App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>`
}

function generateIndexHtml(files) {
  const css = files.filter(f => f.path.endsWith('.css'))
  const js = files.filter(f => f.path.endsWith('.js') && !f.path.endsWith('.config.js'))
  const cssLinks = css.map(f => `  <link rel="stylesheet" href="${f.path}">`).join('\n')
  const jsScripts = js.map(f => `  <script src="${f.path}"></script>`).join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>My Project</title>
${cssLinks}
</head>
<body>
${jsScripts}
</body>
</html>`
}

function generateGitignore(type) {
  const base = ['.DS_Store', 'Thumbs.db', '*.log', '.env', '.env.*', '!.env.example']
  if (['react', 'node'].includes(type)) base.push('node_modules/', 'dist/', 'build/', '.cache/')
  if (type === 'python') base.push('__pycache__/', '*.pyc', 'venv/', '.venv/')
  return base.join('\n')
}

function generateReadme(name, type, files) {
  return `# ${name}\n\n> Built with [Lippid Smart Builder](https://lippid.app)\n\n## Project Type\n${type}\n\n## Files\n${files.map(f => `- \`${f.path}\``).join('\n')}\n`
}

function detectPythonDeps(files) {
  const known = { flask: 'flask', django: 'django', fastapi: 'fastapi', requests: 'requests',
    pandas: 'pandas', numpy: 'numpy', sqlalchemy: 'sqlalchemy', uvicorn: 'uvicorn' }
  const found = new Set()
  const allCode = files.filter(f => f.path.endsWith('.py')).map(f => f.content).join('\n')
  for (const [k, v] of Object.entries(known)) {
    if (allCode.includes(`import ${k}`) || allCode.includes(`from ${k}`)) found.add(v)
  }
  return [...found]
}
