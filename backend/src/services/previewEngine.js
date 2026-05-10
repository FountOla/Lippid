/**
 * Lippid Preview Engine
 * Generates static preview content for different project types
 * ⚠️ NEVER executes user code
 */

import { generateHTMLPreview } from '../preview/htmlPreview.js'
import { generateReactPreview } from '../preview/reactPreview.js'
import { generateStaticPreview } from '../preview/staticPreview.js'

/**
 * Generate preview based on project type
 * @param {Array} files
 * @param {string} projectType
 * @returns {{ type: string, content: string }}
 */
export function generatePreview(files, projectType) {
  switch (projectType) {
    case 'html':
      return generateHTMLPreview(files)
    case 'react':
      return generateReactPreview(files)
    case 'node':
    case 'python':
    case 'unknown':
    default:
      return generateStaticPreview(files, projectType)
  }
}
