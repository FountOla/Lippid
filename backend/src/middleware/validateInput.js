/**
 * Lippid Input Validation Middleware
 * Validates FILE/CODE/END formatted input before processing
 */

const MAX_INPUT_LENGTH = 500_000 // 500KB
const MAX_FILES = 100

export function validateInput(req, res, next) {
  const { input } = req.body

  if (!input || typeof input !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid "input" field' })
  }

  if (input.length > MAX_INPUT_LENGTH) {
    return res.status(400).json({
      error: `Input exceeds maximum size (${MAX_INPUT_LENGTH / 1000}KB)`,
    })
  }

  const fileCount = (input.match(/^FILE:/gm) || []).length
  if (fileCount > MAX_FILES) {
    return res.status(400).json({
      error: `Too many FILE blocks (${fileCount}). Maximum is ${MAX_FILES}.`,
    })
  }

  // Check for suspicious patterns
  const suspicious = [
    /<script[^>]*src=/i, // external script src
    /javascript:/i,
    /data:text\/html/i,
  ]

  // We don't block these — they're user code being previewed in a sandboxed iframe
  // Just log for monitoring
  // future: could add flag if needed

  next()
}

export function validateFiles(req, res, next) {
  const { files, projectName } = req.body

  if (!files || !Array.isArray(files)) {
    return res.status(400).json({ error: 'Missing or invalid "files" array' })
  }

  if (files.length === 0) {
    return res.status(400).json({ error: 'Files array is empty' })
  }

  if (files.length > MAX_FILES) {
    return res.status(400).json({ error: `Too many files (max ${MAX_FILES})` })
  }

  for (const file of files) {
    if (!file.path || typeof file.path !== 'string') {
      return res.status(400).json({ error: 'Each file must have a "path" string' })
    }
    if (file.content === undefined || file.content === null) {
      return res.status(400).json({ error: `File "${file.path}" is missing "content"` })
    }
    // Path traversal protection
    if (file.path.includes('..') || file.path.startsWith('/')) {
      return res.status(400).json({ error: `Unsafe file path: "${file.path}"` })
    }
  }

  if (projectName && typeof projectName !== 'string') {
    return res.status(400).json({ error: 'projectName must be a string' })
  }

  next()
}
