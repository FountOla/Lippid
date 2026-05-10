/**
 * Lippid Sanitize Utils
 */

export function sanitizeFilename(name) {
  return name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\.\./g, '')
    .trim()
}

export function sanitizeProjectName(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_.]/g, '')
    .replace(/^[-_.]+|[-_.]+$/g, '')
    .replace(/-{2,}/g, '-')
    .substring(0, 64) || 'lippid-project'
}

export function formatFileSize(bytes) {
  if (bytes === 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function getFileIcon(path) {
  const ext = path.split('.').pop()?.toLowerCase()
  const map = {
    jsx: '⚛', tsx: '⚛', js: 'JS', ts: 'TS',
    py: 'PY', html: 'HT', css: 'CS', json: '{}',
    md: 'MD', env: 'EV', sh: 'SH', yml: 'YM',
    yaml: 'YM', svg: 'SV', txt: 'TX',
  }
  return map[ext] || '—'
}

export function getLanguageColor(lang) {
  const colors = {
    javascript: '#f59e0b', jsx: '#61dafb', typescript: '#3b82f6',
    tsx: '#3b82f6', python: '#f59e0b', html: '#ef4444', css: '#8b5cf6',
    json: '#10b981', markdown: '#8b99b0', text: '#4a5568',
    shell: '#10b981', yaml: '#06b6d4',
  }
  return colors[lang] || '#4a5568'
}
