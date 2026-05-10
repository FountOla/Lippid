/**
 * Lippid Backend Parser Service
 * Parses FILE/CODE/END structured input into file objects
 */

/**
 * Parse raw structured code input
 * @param {string} input
 * @returns {{ files: Array, errors: Array, warnings: Array }}
 */
export function parseInput(input) {
  const errors = []
  const warnings = []
  const files = []
  const seenPaths = new Set()

  if (!input || typeof input !== 'string' || !input.trim()) {
    return { files: [], errors: ['Input is empty or invalid'], warnings: [] }
  }

  const text = input.trim()

  // Split blocks on FILE: boundaries
  const rawBlocks = text.split(/(?=^FILE:)/m).filter(b => b.trim().startsWith('FILE:'))

  if (rawBlocks.length === 0) {
    return {
      files: [],
      errors: ['No FILE: blocks found. Format: FILE: path\\nCODE:\\n...content...\\nEND'],
      warnings: [],
    }
  }

  for (let i = 0; i < rawBlocks.length; i++) {
    const block = rawBlocks[i]
    const blockNum = i + 1

    // Parse FILE: header
    const fileMatch = block.match(/^FILE:\s*(.+)$/m)
    if (!fileMatch || !fileMatch[1].trim()) {
      errors.push(`Block ${blockNum}: Invalid or empty FILE: path`)
      continue
    }

    const rawPath = fileMatch[1].trim()
    const filePath = sanitizePath(rawPath)

    if (!filePath) {
      errors.push(`Block ${blockNum}: Empty file path after sanitization`)
      continue
    }

    // Validate path safety
    if (filePath.includes('..') || filePath.startsWith('/')) {
      errors.push(`Block ${blockNum}: Unsafe file path "${rawPath}" — path traversal not allowed`)
      continue
    }

    // Check CODE: marker
    if (!block.includes('CODE:')) {
      errors.push(`Block ${blockNum} (${filePath}): Missing CODE: marker`)
      continue
    }

    // Check END marker
    const hasEnd = /\nEND\s*$/.test(block) || /\nEND\n/.test(block)
    if (!hasEnd) {
      errors.push(`Block ${blockNum} (${filePath}): Missing END marker`)
      continue
    }

    // Extract code content between CODE: and END
    let content = ''
    const codeMatch = block.match(/CODE:\s*\n([\s\S]*?)\nEND/m)
    if (codeMatch) {
      content = codeMatch[1]
    } else {
      // Try inline CODE: content
      const altMatch = block.match(/CODE:\s*([\s\S]*?)\nEND/m)
      if (altMatch) {
        content = altMatch[1].trimStart()
      } else {
        errors.push(`Block ${blockNum} (${filePath}): Could not parse code block`)
        continue
      }
    }

    // Duplicate check
    if (seenPaths.has(filePath)) {
      warnings.push(`Duplicate path "${filePath}" in block ${blockNum} — using latest version`)
      const idx = files.findIndex(f => f.path === filePath)
      if (idx > -1) files.splice(idx, 1)
    }
    seenPaths.add(filePath)

    const ext = filePath.split('.').pop()?.toLowerCase() || ''

    files.push({
      path: filePath,
      content,
      extension: ext,
      language: detectLanguage(ext),
      size: Buffer.byteLength(content, 'utf8'),
    })
  }

  return { files, errors, warnings }
}

function sanitizePath(path) {
  return path
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\.{2,}\//g, '')
    .trim()
}

function detectLanguage(ext) {
  const map = {
    js: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx',
    py: 'python', html: 'html', css: 'css', json: 'json',
    md: 'markdown', txt: 'text', sh: 'shell', yml: 'yaml',
    yaml: 'yaml', env: 'env', svg: 'html', xml: 'xml',
    sql: 'sql', java: 'java', go: 'go', rs: 'rust', rb: 'ruby',
  }
  return map[ext] || 'text'
}
