/**
 * Lippid Project Name Detector
 * Detection order: package.json name → HTML title → COMMENT: PROJECT: → fallback
 */

/**
 * Detect project name from parsed files
 * @param {Array} files - Array of { path, content }
 * @returns {string} sanitized project name
 */
export function detectProjectName(files) {
  if (!files || files.length === 0) return 'lippid-project'

  // 1. Check package.json "name" field
  const pkgFile = files.find(f => f.path === 'package.json' || f.path.endsWith('/package.json'))
  if (pkgFile) {
    try {
      const pkg = JSON.parse(pkgFile.content)
      if (pkg.name && typeof pkg.name === 'string' && pkg.name.trim()) {
        return sanitizeName(pkg.name)
      }
    } catch {
      // not valid JSON, continue
    }
  }

  // 2. Check HTML <title> tag
  const htmlFile = files.find(f =>
    f.path.endsWith('.html') || f.path === 'index.html'
  )
  if (htmlFile) {
    const titleMatch = htmlFile.content.match(/<title[^>]*>([^<]+)<\/title>/i)
    if (titleMatch && titleMatch[1].trim()) {
      return sanitizeName(titleMatch[1])
    }
  }

  // 3. Check for COMMENT: PROJECT: in any file
  for (const file of files) {
    const commentMatch = file.content.match(/(?:#|\/\/|\/\*)\s*PROJECT:\s*([^\n\r*]+)/i)
    if (commentMatch && commentMatch[1].trim()) {
      return sanitizeName(commentMatch[1])
    }
  }

  // 4. Try to infer from root-level entry file name
  const entryFiles = ['index.js', 'index.ts', 'app.js', 'main.js', 'main.py', 'app.py']
  const rootFiles = files.filter(f => !f.path.includes('/'))
  if (rootFiles.length > 0 && !entryFiles.includes(rootFiles[0]?.path?.toLowerCase())) {
    const name = rootFiles[0].path.replace(/\.[^.]+$/, '')
    if (name && name.length > 1) return sanitizeName(name)
  }

  return 'lippid-project'
}

/**
 * Sanitize a name to be safe as a folder/zip name
 */
export function sanitizeName(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_.]/g, '')
    .replace(/^[-_.]+/, '')
    .replace(/[-_.]+$/, '')
    .replace(/[-]{2,}/g, '-')
    .substring(0, 64)
    || 'lippid-project'
}
