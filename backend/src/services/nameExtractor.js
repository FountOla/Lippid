/**
 * Lippid Name Extractor
 * Detects project name in priority order
 */

export function extractProjectName(files) {
  if (!files || files.length === 0) return 'lippid-project'

  // 1. package.json "name"
  const pkg = files.find(f => f.path === 'package.json' || f.path.endsWith('/package.json'))
  if (pkg) {
    try {
      const parsed = JSON.parse(pkg.content)
      if (parsed.name && typeof parsed.name === 'string' && parsed.name.trim()) {
        return sanitize(parsed.name)
      }
    } catch {}
  }

  // 2. HTML <title>
  const html = files.find(f => f.path.endsWith('.html'))
  if (html) {
    const m = html.content.match(/<title[^>]*>([^<]+)<\/title>/i)
    if (m && m[1].trim()) return sanitize(m[1])
  }

  // 3. COMMENT: PROJECT: in any file
  for (const f of files) {
    const m = f.content.match(/(?:#|\/\/|\/\*)\s*PROJECT:\s*([^\n\r*]+)/i)
    if (m && m[1].trim()) return sanitize(m[1])
  }

  // 4. Fallback
  return 'lippid-project'
}

export function sanitize(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_.]/g, '')
    .replace(/^[-_.]+|[-_.]+$/g, '')
    .replace(/-{2,}/g, '-')
    .substring(0, 64) || 'lippid-project'
}
