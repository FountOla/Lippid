/**
 * Lippid ZIP Builder
 * Builds a downloadable ZIP file from parsed files
 */

import JSZip from 'jszip'

/**
 * Build a ZIP buffer from file objects
 * @param {Array} files - [{ path, content }]
 * @param {string} projectName
 * @returns {Promise<Buffer>}
 */
export async function buildZip(files, projectName) {
  const zip = new JSZip()
  const rootFolder = zip.folder(projectName)

  for (const file of files) {
    if (!file.path || file.content === undefined) continue

    // Sanitize path — strip leading slashes, prevent traversal
    const safePath = file.path
      .replace(/^\/+/, '')
      .replace(/\.\.\//g, '')
      .replace(/\\/g, '/')

    // Create nested directory structure
    const parts = safePath.split('/')
    const filename = parts.pop()
    let folder = rootFolder

    for (const part of parts) {
      if (part) folder = folder.folder(part)
    }

    folder.file(filename, file.content, { binary: false })
  }

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  })
}
