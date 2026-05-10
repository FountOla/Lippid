/**
 * Lippid Payment Auth Middleware  v3.0
 *
 * Manages the in-memory verified-payment token store.
 * These tokens are short-lived (30 min) and survive restart via re-issuance
 * from the DB record in /payment/verify.
 *
 * Why in-memory for tokens (not DB)?
 * → Speed: every /build request needs an instant check
 * → Short TTL: tokens expire in 30 min — low risk window
 * → Idempotent issuance: /verify re-issues tokens from DB on restart
 *
 * The DB (paymentDb.js) is the authoritative record of payment history.
 * This module is the fast in-memory gate for the ZIP download endpoint.
 */

import { updateTransaction, findByTransactionId } from '../db/paymentDb.js'

// In-memory store: transactionId → { verified, consumed, ts, projectName }
const verifiedPayments = new Map()

// 30-minute TTL — matches what we show users in error messages
const TOKEN_TTL_MS = 30 * 60 * 1000

// ─── Core functions ───────────────────────────────────────────────────────────

/**
 * Issue a download token for a verified transaction.
 * Called by payment route AFTER Flutterwave confirms success.
 */
export function markPaymentVerified(transactionId, projectName) {
  verifiedPayments.set(String(transactionId), {
    verified:    true,
    consumed:    false,
    ts:          Date.now(),
    projectName: projectName || 'unknown',
  })
  console.log(`[Auth] Token issued: ${String(transactionId).slice(0, 16)}…`)
}

/**
 * Check if a download token exists and is still valid.
 */
export function isPaymentVerified(transactionId) {
  const entry = verifiedPayments.get(String(transactionId))
  if (!entry) return false

  if (Date.now() - entry.ts > TOKEN_TTL_MS) {
    verifiedPayments.delete(String(transactionId))
    return false
  }

  return entry.verified === true && entry.consumed !== true
}

/**
 * Check if a token was already consumed (double-spend prevention).
 */
export function isPaymentConsumed(transactionId) {
  return verifiedPayments.get(String(transactionId))?.consumed === true
}

/**
 * Consume a token after delivery.
 * Idempotent — safe to call multiple times.
 * Also marks DB record as 'consumed' for audit trail.
 */
export function consumePayment(transactionId) {
  const tid   = String(transactionId)
  const entry = verifiedPayments.get(tid)

  if (entry) {
    entry.consumed = true
    verifiedPayments.set(tid, entry)
    // Remove from memory after 60s grace period (allows duplicate request detection)
    setTimeout(() => verifiedPayments.delete(tid), 60_000).unref()
  }

  // Persist 'consumed' status to DB for audit
  try {
    const dbRecord = findByTransactionId(tid)
    if (dbRecord && dbRecord.status === 'success') {
      updateTransaction(dbRecord.txRef, {
        status:     'consumed',
        consumedAt: new Date().toISOString(),
      })
    }
  } catch (err) {
    // Non-fatal — in-memory consumed flag is the gatekeeper
    console.warn('[Auth] Could not update DB consumed status:', err.message)
  }
}

// ─── Middleware ───────────────────────────────────────────────────────────────

/**
 * Express middleware: block /build unless payment is verified.
 * Accepts transaction_id from request body or X-Transaction-Id header.
 */
export function requirePayment(req, res, next) {
  const transactionId =
    req.body?.transaction_id ||
    req.headers['x-transaction-id']

  if (!transactionId) {
    return res.status(402).json({
      error:   'Payment required',
      message: 'transaction_id is missing. Complete payment before downloading.',
    })
  }

  const tid = String(transactionId)

  // Double-spend check — consumed tokens get 409
  if (isPaymentConsumed(tid)) {
    return res.status(409).json({
      error:   'Token already used',
      message: 'This payment token was already used for a download. Please make a new payment.',
      code:    'TOKEN_CONSUMED',
    })
  }

  if (!isPaymentVerified(tid)) {
    return res.status(402).json({
      error:   'Payment not verified',
      message: 'This transaction has not been verified or the token has expired (30 min TTL). Re-verify or make a new payment.',
      code:    'TOKEN_INVALID',
    })
  }

  req.transactionId = tid
  next()
}

// ─── Cleanup ──────────────────────────────────────────────────────────────────

setInterval(() => {
  const now = Date.now()
  for (const [id, entry] of verifiedPayments.entries()) {
    if (now - entry.ts > TOKEN_TTL_MS) verifiedPayments.delete(id)
  }
}, 5 * 60 * 1000).unref()
