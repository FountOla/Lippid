/**
 * Lippid FILE/CODE/END Parser
 * Parses structured code input into file map
 */

export const PARSE_ERRORS = {
  EMPTY_INPUT: 'Input is empty',
  NO_FILE_BLOCKS: 'No FILE: blocks found. Use FILE: path/to/file format',
  MISSING_CODE: 'FILE block missing CODE: marker',
  MISSING_END: 'FILE block missing END marker',
  DUPLICATE_FILE: 'Duplicate file path detected',
}

/**
 * Parse structured FILE/CODE/END input into array of file objects
 * @param {string} input - Raw user input
 * @returns {{ files: Array, errors: Array, warnings: Array }}
 */
export function parseInput(input) {
  const errors = []
  const warnings = []
  const files = []
  const seenPaths = new Set()

  if (!input || !input.trim()) {
    return { files: [], errors: [PARSE_ERRORS.EMPTY_INPUT], warnings: [] }
  }

  const text = input.trim()

  // Split on FILE: markers
  const fileBlockRegex = /FILE:\s*([^\n]+)\n([\s\S]*?)(?=\nFILE:|\s*$)/g
  const matches = [...text.matchAll(fileBlockRegex)]

  if (matches.length === 0) {
    // Try to find partial FILE: blocks
    if (!text.includes('FILE:')) {
      return { files: [], errors: [PARSE_ERRORS.NO_FILE_BLOCKS], warnings: [] }
    }
  }

  // Re-parse more robustly: split by FILE: prefix
  const rawBlocks = text.split(/(?=^FILE:)/m).filter(b => b.trim().startsWith('FILE:'))

  if (rawBlocks.length === 0) {
    return { files: [], errors: [PARSE_ERRORS.NO_FILE_BLOCKS], warnings: [] }
  }

  for (let i = 0; i < rawBlocks.length; i++) {
    const block = rawBlocks[i]
    const blockNum = i + 1

    // Extract file path
    const fileMatch = block.match(/^FILE:\s*(.+)$/m)
    if (!fileMatch) {
      errors.push(`Block ${blockNum}: Invalid FILE: header`)
      continue
    }

    const filePath = fileMatch[1].trim()

    // Check for CODE: marker
    if (!block.includes('CODE:')) {
      errors.push(`Block ${blockNum} (${filePath}): ${PARSE_ERRORS.MISSING_CODE}`)
      continue
    }

    // Check for END marker
    if (!block.includes('\nEND') && !block.includes('\nEND\n') && !block.trim().endsWith('END')) {
      errors.push(`Block ${blockNum} (${filePath}): ${PARSE_ERRORS.MISSING_END}`)
      continue
    }

    // Extract code between CODE: and END
    const codeMatch = block.match(/CODE:\s*\n([\s\S]*?)\nEND/m)
    if (!codeMatch) {
      // Try alternate: CODE: on same line with content
      const altMatch = block.match(/CODE:\s*([\s\S]*?)\nEND/m)
      if (!altMatch) {
        errors.push(`Block ${blockNum} (${filePath}): Could not extract code content`)
        continue
      }
      const content = altMatch[1]
      addFile(filePath, content, blockNum)
      continue
    }

    addFile(filePath, codeMatch[1], blockNum)
  }

  function addFile(filePath, content, blockNum) {
    const cleanPath = sanitizePath(filePath)

    if (seenPaths.has(cleanPath)) {
      warnings.push(`Block ${blockNum}: Duplicate path "${cleanPath}" - overwriting previous`)
    }

    seenPaths.add(cleanPath)

    // Remove duplicate entry if exists
    const existingIdx = files.findIndex(f => f.path === cleanPath)
    if (existingIdx > -1) files.splice(existingIdx, 1)

    files.push({
      path: cleanPath,
      content: content,
      size: new Blob([content]).size,
      extension: getExtension(cleanPath),
      language: detectLanguage(cleanPath),
    })
  }

  return { files, errors, warnings }
}

function sanitizePath(path) {
  return path
    .replace(/\\/g, '/')           // normalize slashes
    .replace(/^\/+/, '')           // remove leading slashes
    .replace(/\.{2,}\//g, '')      // remove path traversal
    .trim()
}

function getExtension(path) {
  const parts = path.split('.')
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : ''
}

function detectLanguage(filePath) {
  const ext = getExtension(filePath)
  const map = {
    js: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx',
    py: 'python', html: 'html', css: 'css', json: 'json',
    md: 'markdown', txt: 'text', sh: 'shell', yml: 'yaml',
    yaml: 'yaml', env: 'env', gitignore: 'text', svg: 'html',
    xml: 'xml', sql: 'sql', java: 'java', go: 'go', rs: 'rust',
  }
  return map[ext] || 'text'
}
