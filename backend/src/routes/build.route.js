/**
 * Lippid Build Route
 * POST /build
 *
 * SECURITY: requirePayment middleware blocks this unless transactionId was
 * verified via Flutterwave API in /payment/verify. ZIP is NEVER generated
 * before backend-confirmed payment.
 *
 * FIX v2.1: consumePayment now fires AFTER res.send() completes via
 * res.on('finish') — prevents token burn on connection drop before delivery.
 */

import { Router }   from 'express'
import { buildZip } from '../services/zipBuilder.js'
import { runSmartMode } from '../services/smartMode.js'
import { validateFiles } from '../middleware/validateInput.js'
import { requirePayment, consumePayment } from '../middleware/authPayment.js'
import { buildLimiter } from '../middleware/rateLimit.js'
import { sanitize }  from '../services/nameExtractor.js'
import { recordDownload } from '../services/stats.js'

const router = Router()

router.post('/', buildLimiter, validateFiles, requirePayment, async (req, res) => {
  const {
    files,
    projectName: rawName = 'lippid-project',
    smartMode    = false,
    projectType  = 'unknown',
    transaction_id,
  } = req.body

  const projectName = sanitize(rawName) || 'lippid-project'

  try {
    // Smart Mode processing (after payment gate, before ZIP)
    let processedFiles = files
    if (smartMode) {
      const result = runSmartMode(files, projectType)
      processedFiles = result.files
    }

    // Build ZIP — only reached because requirePayment passed
    const zipBuffer = await buildZip(processedFiles, projectName)

    // ── Consume token AFTER successful response delivery ────────────────────
    // This prevents token burn if the connection drops before the user
    // receives the file. The token remains valid for retry within its TTL.
    res.once('finish', () => {
      consumePayment(transaction_id)
      recordDownload({
        projectName,
        projectType,
        fileCount:     processedFiles.length,
        transactionId: transaction_id,
      })
      console.log(`[Build] ✓ ZIP delivered: ${projectName}.zip (${processedFiles.length} files, ${zipBuffer.length} bytes) tx=${transaction_id}`)
    })

    res.set({
      'Content-Type':        'application/zip',
      'Content-Disposition': `attachment; filename="${projectName}.zip"`,
      'Content-Length':      zipBuffer.length,
      'X-Project-Name':      projectName,
      'X-File-Count':        processedFiles.length,
    })

    res.send(zipBuffer)

  } catch (err) {
    console.error('[Build] Error:', err)
    res.status(500).json({ error: 'Build failed: ' + err.message })
  }
})

export default router
