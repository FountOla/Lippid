/**
 * Lippid Payment Routes  v3.0 — Production-Ready
 *
 * ─── ENDPOINTS ────────────────────────────────────────────────────────────────
 *  POST   /payment/initiate        Step 1: create transaction, open Flutterwave
 *  POST   /payment/verify          Step 2: verify with FLW API, unlock download
 *  POST   /payment/webhook         FLW pushes status updates automatically
 *  GET    /payment/status/:txRef   Poll transaction status
 *
 * ─── CORE DESIGN PRINCIPLES ───────────────────────────────────────────────────
 *  1. Flutterwave is the source of truth — NOT local storage
 *  2. Transactions are persisted to disk → survive restarts
 *  3. /verify works even if /initiate record is missing (uses FLW directly)
 *  4. Webhook auto-updates transactions without user action
 *  5. Double-spend prevented at DB level (status check before unlock)
 *  6. All inputs sanitized; all routes wrapped in try/catch
 *
 * ─── FLOW ─────────────────────────────────────────────────────────────────────
 *  Browser → POST /initiate → DB.createTransaction → Flutterwave checkout
 *  User pays → FLW calls webhook → DB.updateTransaction(status:'success')
 *  Browser → POST /verify   → FLW API confirm → markPaymentVerified → unlock
 *  Browser → POST /build    → requirePayment check → ZIP download
 */

import { Router }      from 'express'
import { randomUUID }  from 'crypto'
import { createHmac }  from 'crypto'

import { FLUTTERWAVE_CONFIG } from '../config/flutterwave.js'
import { markPaymentVerified, isPaymentConsumed } from '../middleware/authPayment.js'
import { paymentLimiter, webhookLimiter } from '../middleware/rateLimit.js'
import {
  createTransaction,
  getTransaction,
  updateTransaction,
  findByTransactionId,
  pruneExpiredTransactions,
} from '../db/paymentDb.js'
import {
  recordPaymentAttempt,
  recordPaymentSuccess,
  recordPaymentFailure,
} from '../services/stats.js'

const router = Router()

// Prune expired entries every 15 minutes
setInterval(pruneExpiredTransactions, 15 * 60 * 1000).unref()

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Detect demo mode (no real FLW keys) */
function isDemoMode() {
  return (
    process.env.PAYMENT_MODE === 'demo' ||
    !FLUTTERWAVE_CONFIG.secretKey ||
    FLUTTERWAVE_CONFIG.secretKey.includes('your-key') ||
    FLUTTERWAVE_CONFIG.secretKey.includes('FLWSECK_TEST-your')
  )
}

/** Validate txRef format — must match our issued pattern */
function isValidTxRef(ref) {
  return typeof ref === 'string' && /^lippid-[a-f0-9-]{36}$/.test(ref)
}

/** Sanitize string input */
function sanitizeStr(str, maxLen = 64) {
  if (typeof str !== 'string') return ''
  return str.trim().substring(0, maxLen)
}

/**
 * Call Flutterwave's verify endpoint.
 * Returns the parsed transaction data, or throws on error.
 *
 * FLW docs: GET https://api.flutterwave.com/v3/transactions/:id/verify
 */
async function verifyWithFlutterwave(transactionId) {
  const response = await fetch(
    `https://api.flutterwave.com/v3/transactions/${transactionId}/verify`,
    {
      method:  'GET',
      headers: {
        'Authorization': `Bearer ${FLUTTERWAVE_CONFIG.secretKey}`,
        'Content-Type':  'application/json',
      },
      signal: AbortSignal.timeout(15_000),  // 15s timeout
    }
  )

  if (!response.ok) {
    if (response.status === 404) {
      throw Object.assign(new Error('Transaction not found on Flutterwave'), { code: 'FLW_NOT_FOUND', status: 404 })
    }
    throw new Error(`Flutterwave API returned HTTP ${response.status}`)
  }

  const body = await response.json()

  if (body.status !== 'success') {
    throw new Error(`Flutterwave gateway error: ${body.message || 'unexpected response'}`)
  }

  return body.data  // the transaction object from FLW
}

/**
 * Run all security checks on a FLW transaction object.
 * Returns { ok: true } or { ok: false, reason, code }
 */
function validateFlwTransaction(flwTx, expected) {
  // Status must be 'successful'
  if (flwTx.status !== 'successful') {
    return { ok: false, reason: `status="${flwTx.status}"`, code: 'NOT_SUCCESSFUL' }
  }

  // Amount must match (allow FLW rounding: within ±1 of expected)
  if (flwTx.amount < expected.amount - 1) {
    return {
      ok:     false,
      reason: `amount expected ${expected.amount}, got ${flwTx.amount}`,
      code:   'AMOUNT_MISMATCH',
    }
  }

  // Currency must match
  if (flwTx.currency !== expected.currency) {
    return {
      ok:     false,
      reason: `currency expected ${expected.currency}, got ${flwTx.currency}`,
      code:   'CURRENCY_MISMATCH',
    }
  }

  // If tx_ref is present in the FLW response, it must match what we expect
  if (flwTx.tx_ref && expected.txRef && flwTx.tx_ref !== expected.txRef) {
    return {
      ok:     false,
      reason: `tx_ref mismatch: expected ${expected.txRef}, got ${flwTx.tx_ref}`,
      code:   'TXREF_MISMATCH',
    }
  }

  return { ok: true }
}

// ─── POST /payment/initiate ───────────────────────────────────────────────────
//
// Step 1: browser calls this first.
// Creates a transaction record in the DB and returns Flutterwave config.
//
// Why persist before checkout?
// → If the user pays and the server restarts before verify is called,
//   we can still reconstruct the context from the DB (or FLW directly).

router.post('/initiate', paymentLimiter, (req, res) => {
  try {
    const projectName = sanitizeStr(req.body?.projectName)
    const filesCount  = Number(req.body?.filesCount) || 0

    if (!projectName) {
      return res.status(400).json({ error: 'projectName is required' })
    }

    // Use crypto.randomUUID() — cryptographically secure, not guessable
    const txRef = `lippid-${randomUUID()}`

    // Persist to disk before opening checkout
    const tx = createTransaction(txRef, {
      projectName,
      filesCount,
      amount:   FLUTTERWAVE_CONFIG.amount,
      currency: FLUTTERWAVE_CONFIG.currency,
    })

    // Record in stats
    recordPaymentAttempt({
      txRef,
      projectName,
      amount:   tx.amount,
      currency: tx.currency,
    })

    console.log(`[Payment] Initiated txRef=${txRef} project=${projectName}`)

    return res.json({
      txRef,
      amount:      tx.amount,
      currency:    tx.currency,
      publicKey:   FLUTTERWAVE_CONFIG.publicKey,
      title:       FLUTTERWAVE_CONFIG.title,
      description: `Download ${projectName}.zip (${filesCount} files)`,
    })

  } catch (err) {
    console.error('[Payment/initiate] Error:', err.message)
    return res.status(500).json({ error: 'Failed to create payment session. Please try again.' })
  }
})

// ─── POST /payment/verify ─────────────────────────────────────────────────────
//
// Step 2: called after Flutterwave's checkout callback fires.
// ALWAYS re-verifies with Flutterwave API — never trusts frontend status.
//
// KEY CHANGE FROM v2: if the DB record is missing (e.g. server restarted),
// we still attempt FLW verification using the transactionId directly.
// Flutterwave is the source of truth.

router.post('/verify', paymentLimiter, async (req, res) => {
  try {
    const transactionId = sanitizeStr(String(req.body?.transactionId || ''), 64)
    const txRef         = sanitizeStr(String(req.body?.txRef         || ''), 128)

    if (!transactionId) {
      return res.status(400).json({
        verified: false,
        error:    'transactionId is required',
      })
    }

    // ── Guard: already consumed ─────────────────────────────────────────────
    if (isPaymentConsumed(transactionId)) {
      return res.status(409).json({
        verified: false,
        error:    'This transaction was already used to download a file. Please make a new payment.',
        code:     'TOKEN_ALREADY_CONSUMED',
      })
    }

    // ── Load DB record (optional — server may have restarted) ───────────────
    // If txRef is present, try to find by txRef first; fall back to FLW data
    let dbTx = txRef ? getTransaction(txRef) : null

    // If DB record already shows success, check if in-memory token exists
    if (dbTx?.status === 'success' && dbTx.transactionId) {
      // Re-issue in-memory token (covers restart-after-verify-before-build case)
      markPaymentVerified(dbTx.transactionId, dbTx.projectName)
      console.log(`[Payment] Re-issued token for already-verified tx=${txRef}`)
      return res.json({
        verified:      true,
        transactionId: dbTx.transactionId,
        message:       'Payment verified. Download unlocked ✔',
        projectName:   dbTx.projectName,
        amount:        dbTx.amount,
        currency:      dbTx.currency,
      })
    }

    // ── Demo mode ───────────────────────────────────────────────────────────
    if (isDemoMode()) {
      console.log(`[Payment] DEMO — auto-verified transactionId=${transactionId}`)

      const projectName = dbTx?.projectName || 'demo-project'
      const amount      = dbTx?.amount   || FLUTTERWAVE_CONFIG.amount
      const currency    = dbTx?.currency || FLUTTERWAVE_CONFIG.currency

      // Persist success to DB
      if (dbTx) {
        updateTransaction(txRef, {
          status:        'success',
          transactionId,
          verifiedAt:    new Date().toISOString(),
          flwData:       { demo: true },
        })
      }

      markPaymentVerified(transactionId, projectName)
      recordPaymentSuccess({ transactionId, txRef, amount, currency, projectName })

      return res.json({
        verified:      true,
        demo:          true,
        transactionId,
        message:       'Payment verified. Download unlocked ✔',
        projectName,
      })
    }

    // ── Live: verify with Flutterwave API ───────────────────────────────────
    // This is the ONLY authoritative source of payment truth.
    let flwTx
    try {
      flwTx = await verifyWithFlutterwave(transactionId)
    } catch (flwErr) {
      if (flwErr.code === 'FLW_NOT_FOUND') {
        if (dbTx) recordPaymentFailure({ txRef, reason: 'not found on FLW', projectName: dbTx.projectName })
        return res.status(404).json({
          verified: false,
          error:    'Transaction not found on Flutterwave. Make sure payment was completed.',
        })
      }
      if (flwErr.name === 'TimeoutError' || flwErr.name === 'AbortError') {
        return res.status(503).json({
          verified:  false,
          error:     'Payment gateway timed out. Please wait 30 seconds and click "Re-verify Payment".',
          retryable: true,
        })
      }
      throw flwErr
    }

    // ── Security checks ─────────────────────────────────────────────────────
    // Use DB amounts if available; fall back to server config
    const expected = {
      amount:   dbTx?.amount   ?? FLUTTERWAVE_CONFIG.amount,
      currency: dbTx?.currency ?? FLUTTERWAVE_CONFIG.currency,
      txRef:    dbTx?.txRef    ?? txRef,
    }

    const check = validateFlwTransaction(flwTx, expected)
    if (!check.ok) {
      const projectName = dbTx?.projectName || 'unknown'
      recordPaymentFailure({ txRef, reason: check.reason, projectName })

      if (dbTx) {
        updateTransaction(txRef, { status: 'failed', flwData: flwTx })
      }

      console.warn(`[Payment] Validation failed: ${check.reason} (${check.code})`)
      return res.status(402).json({
        verified: false,
        error:    buildValidationErrorMessage(check.code, flwTx, expected),
        code:     check.code,
      })
    }

    // ── All checks passed — unlock download ─────────────────────────────────
    const projectName = dbTx?.projectName || flwTx.meta?.projectName || 'project'

    // Persist success
    if (dbTx) {
      updateTransaction(txRef, {
        status:        'success',
        transactionId: String(transactionId),
        verifiedAt:    new Date().toISOString(),
        flwData:       flwTx,
      })
    } else {
      // No DB record (server restart case) — create a success record for audit
      const syntheticTxRef = flwTx.tx_ref || txRef || `recovered-${Date.now()}`
      try {
        createTransaction(syntheticTxRef, {
          projectName,
          filesCount:    0,
          amount:        flwTx.amount,
          currency:      flwTx.currency,
        })
        updateTransaction(syntheticTxRef, {
          status:        'success',
          transactionId: String(transactionId),
          verifiedAt:    new Date().toISOString(),
          flwData:       flwTx,
        })
      } catch {}  // non-fatal: audit record creation shouldn't block unlock
    }

    markPaymentVerified(transactionId, projectName)
    recordPaymentSuccess({
      transactionId,
      txRef,
      amount:      flwTx.amount,
      currency:    flwTx.currency,
      projectName,
    })

    console.log(`[Payment] ✓ Verified transactionId=${transactionId} txRef=${txRef} ${flwTx.amount} ${flwTx.currency}`)

    return res.json({
      verified:      true,
      transactionId,
      message:       'Payment verified. Download unlocked ✔',
      projectName,
      amount:        flwTx.amount,
      currency:      flwTx.currency,
    })

  } catch (err) {
    console.error('[Payment/verify] Unexpected error:', err.message)
    return res.status(500).json({
      verified:  false,
      error:     'Verification failed due to a server error. Contact support with your transaction ID.',
      retryable: true,
    })
  }
})

// ─── POST /payment/webhook ────────────────────────────────────────────────────
//
// Flutterwave calls this endpoint automatically when a payment status changes.
// This is the preferred way to receive payment updates — no polling needed.
//
// Setup: in your Flutterwave dashboard → Settings → Webhooks
//   URL: https://your-domain.com/payment/webhook
//   Secret hash: set FLW_WEBHOOK_SECRET in .env to match
//
// Signature verification: FLW sends 'verif-hash' header with your secret.
// We reject any request that doesn't have the correct hash.

router.post('/webhook', webhookLimiter, async (req, res) => {
  try {
    // ── Signature verification ──────────────────────────────────────────────
    const webhookSecret = process.env.FLW_WEBHOOK_SECRET
    const signature     = req.headers['verif-hash']

    if (webhookSecret) {
      if (!signature || signature !== webhookSecret) {
        console.warn('[Webhook] Invalid signature — request rejected')
        return res.status(401).json({ error: 'Invalid webhook signature' })
      }
    } else {
      console.warn('[Webhook] FLW_WEBHOOK_SECRET not set — skipping signature check (not recommended in production)')
    }

    const payload = req.body
    const event   = payload?.event

    console.log(`[Webhook] Received event="${event}" id=${payload?.data?.id}`)

    // ── Only process charge completion events ───────────────────────────────
    if (event !== 'charge.completed') {
      return res.json({ received: true, processed: false, reason: `event "${event}" not handled` })
    }

    const flwTx = payload.data
    if (!flwTx || !flwTx.id) {
      return res.status(400).json({ error: 'Invalid webhook payload: missing data.id' })
    }

    const transactionId = String(flwTx.id)
    const txRef         = flwTx.tx_ref || ''

    // ── Prevent duplicate processing ────────────────────────────────────────
    const existing = findByTransactionId(transactionId)
    if (existing?.status === 'success' || existing?.status === 'consumed') {
      console.log(`[Webhook] Already processed transactionId=${transactionId} — skipping`)
      return res.json({ received: true, processed: false, reason: 'already processed' })
    }

    if (isPaymentConsumed(transactionId)) {
      return res.json({ received: true, processed: false, reason: 'token already consumed' })
    }

    // ── Re-verify with FLW API (never trust webhook payload alone) ──────────
    // FLW recommends always re-verifying even for webhooks
    let verifiedTx
    try {
      verifiedTx = await verifyWithFlutterwave(transactionId)
    } catch (err) {
      console.error('[Webhook] FLW re-verify failed:', err.message)
      // Return 200 so FLW doesn't retry — log the failure
      return res.json({ received: true, processed: false, reason: 'verification failed: ' + err.message })
    }

    if (verifiedTx.status !== 'successful') {
      // Not a successful payment — update DB status if record exists
      const dbTx = txRef ? getTransaction(txRef) : existing
      if (dbTx) {
        updateTransaction(dbTx.txRef, { status: 'failed', flwData: verifiedTx })
      }
      console.log(`[Webhook] Payment NOT successful: status=${verifiedTx.status}`)
      return res.json({ received: true, processed: true, outcome: 'not_successful' })
    }

    // ── Payment confirmed successful ─────────────────────────────────────────
    const dbTx       = txRef ? getTransaction(txRef) : existing
    const projectName = dbTx?.projectName || 'project'

    // Update DB record
    if (dbTx) {
      updateTransaction(dbTx.txRef, {
        status:        'success',
        transactionId,
        verifiedAt:    new Date().toISOString(),
        flwData:       verifiedTx,
      })
    } else {
      // Create record if server restarted and lost the pending tx
      try {
        const syntheticRef = txRef || `webhook-${transactionId}`
        createTransaction(syntheticRef, {
          projectName,
          filesCount: 0,
          amount:     verifiedTx.amount,
          currency:   verifiedTx.currency,
        })
        updateTransaction(syntheticRef, {
          status:        'success',
          transactionId,
          verifiedAt:    new Date().toISOString(),
          flwData:       verifiedTx,
        })
      } catch {}
    }

    // Mark payment verified in-memory (enables download)
    markPaymentVerified(transactionId, projectName)

    recordPaymentSuccess({
      transactionId,
      txRef,
      amount:      verifiedTx.amount,
      currency:    verifiedTx.currency,
      projectName,
    })

    console.log(`[Webhook] ✓ Processed transactionId=${transactionId} txRef=${txRef} amount=${verifiedTx.amount}`)
    return res.json({ received: true, processed: true, outcome: 'success' })

  } catch (err) {
    console.error('[Webhook] Unexpected error:', err.message)
    // Return 200 to prevent FLW from retrying — log and investigate separately
    return res.json({ received: true, processed: false, error: 'internal error' })
  }
})

// ─── GET /payment/status/:txRef ───────────────────────────────────────────────
//
// Poll the status of a transaction by txRef.
// Used by the frontend to show real-time payment progress.

router.get('/status/:txRef', paymentLimiter, (req, res) => {
  try {
    const txRef = sanitizeStr(req.params.txRef, 128)

    if (!txRef) {
      return res.status(400).json({ error: 'txRef is required' })
    }

    const tx = getTransaction(txRef)

    if (!tx) {
      return res.json({ found: false, verified: false })
    }

    return res.json({
      found:       true,
      status:      tx.status,
      verified:    tx.status === 'success',
      projectName: tx.projectName,
      amount:      tx.amount,
      currency:    tx.currency,
      createdAt:   tx.createdAt,
    })

  } catch (err) {
    console.error('[Payment/status] Error:', err.message)
    return res.status(500).json({ error: 'Could not fetch payment status' })
  }
})

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildValidationErrorMessage(code, flwTx, expected) {
  switch (code) {
    case 'NOT_SUCCESSFUL':
      return `Payment status is "${flwTx.status}". Only "successful" payments unlock downloads.`
    case 'AMOUNT_MISMATCH':
      return `Amount mismatch. Expected ${expected.currency} ${expected.amount}, received ${flwTx.amount}.`
    case 'CURRENCY_MISMATCH':
      return `Currency mismatch. Expected ${expected.currency}, received ${flwTx.currency}.`
    case 'TXREF_MISMATCH':
      return 'Transaction reference mismatch. This payment cannot unlock this project.'
    default:
      return 'Payment validation failed. Please contact support.'
  }
}

export default router
