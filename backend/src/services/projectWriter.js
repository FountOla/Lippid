/**
 * Lippid Project Writer
 *
 * Writes project files to an isolated temp directory.
 * Named export as specified; delegates to sessionManager for actual I/O.
 *
 * Usage:
 *   const dir = writeProject(files, projectId)
 *   → Returns the absolute path to the project directory
 */

import { mkdirSync, writeFileSync, rmSync } from 'fs'
import { dirname, join }                    from 'path'
import { tmpdir }                           from 'os'

const BASE_DIR = join(tmpdir(), 'lippid-sessions')

/**
 * Write files to a temp directory named by projectId.
 * Clears any existing directory first for a clean slate.
 *
 * @param {Array<{path:string, content:string}>|Object} files
 *   Either an array [{path, content}] or a plain object { path: content }
 * @param {string} projectId
 * @returns {string} absolute path to project directory
 */
export function writeProject(files, projectId) {
  const dir = join(BASE_DIR, `project-${projectId}`)

  // Start clean
  try { rmSync(dir, { recursive: true, force: true }) } catch {}
  mkdirSync(dir, { recursive: true })

  // Normalize: accept both array and object formats
  const fileEntries = Array.isArray(files)
    ? files.map(f => [f.path, f.content])
    : Object.entries(files)

  for (const [filePath, content] of fileEntries) {
    // Sanitize path — block traversal
    const safePath = (filePath || '')
      .replace(/\\/g, '/')
      .replace(/\.\.\//g, '')
      .replace(/^\/+/, '')
      .trim()

    if (!safePath) continue

    const fullPath = join(dir, safePath)

    // Extra security: stay inside dir
    if (!fullPath.startsWith(dir)) continue

    mkdirSync(dirname(fullPath), { recursive: true })
    writeFileSync(fullPath, content || '', 'utf8')
  }

  return dir
}

/**
 * Delete a project directory by projectId.
 */
export function deleteProject(projectId) {
  const dir = join(BASE_DIR, `project-${projectId}`)
  try { rmSync(dir, { recursive: true, force: true }) } catch {}
}
