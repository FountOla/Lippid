import { Router } from 'express'
import { parseInput } from '../services/parser.js'
import { detectProjectType } from '../services/projectDetect.js'
import { extractProjectName } from '../services/nameExtractor.js'
import { validateInput } from '../middleware/validateInput.js'
import { parseLimiter } from '../middleware/rateLimit.js'

const router = Router()

router.post('/', parseLimiter, validateInput, (req, res) => {
  try {
    const { input } = req.body
    const result = parseInput(input)
    const projectType = detectProjectType(result.files)
    const projectName = extractProjectName(result.files)

    res.json({
      files: result.files,
      errors: result.errors,
      warnings: result.warnings,
      projectType,
      projectName,
      fileCount: result.files.length,
    })
  } catch (err) {
    console.error('[Parse Error]', err)
    res.status(500).json({ error: 'Parse failed: ' + err.message })
  }
})

export default router
