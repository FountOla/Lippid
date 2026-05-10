/**
 * Lippid Payment Database  (db/paymentDb.js)
 *
 * Persistent storage for payment transactions.
 * Uses a JSON file with atomic writes (write-then-rename) so the file is
 * never left in a corrupt state if the process crashes mid-write.
 *
 * Storage location: backend/data/transactions.json
 * Survives server restarts, nodemon reloads, and VPS reboots.
 *
 * ─── UPGRADING TO MONGODB ──────────────────────────────────────────────────
 * This file is the ONLY place you need to change when switching databases.
 * Replace the four functions below with MongoDB equivalents — every other
 * file in the payment system will keep working without changes.
 *
 * MongoDB swap example:
 *   createTransaction → collection.insertOne({ _id: txRef, ...data })
 *   getTransaction    → collection.findOne({ _id: txRef })
 *   updateTransaction → collection.updateOne({ _id: txRef }, { $set: updates })
 *   deleteTransaction → collection.deleteOne({ _id: txRef })
 * ──────────────────────────────────────────────────────────────────────────
 *
 * Transaction schema:
 * {
 *   txRef:       string  — unique reference (lippid-<uuid>)
 *   transactionId: string | null  — Flutterwave transaction ID (set at verify)
 *   projectName: string
 *   filesCount:  number
 *   amount:      number
 *   currency:    string
 *   status:      'pending' | 'success' | 'failed' | 'consumed'
 *   createdAt:   ISO string
 *   updatedAt:   ISO string
 *   verifiedAt:  ISO string | null
 *   consumedAt:  ISO string | null
 *   flwData:     object | null  — raw Flutterwave response (for audit)
 * }
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'fs'
import { join, dirname }   from 'path'
import { fileURLToPath }   from 'url'

// ─── File paths ───────────────────────────────────────────────────────────────

const __dir   = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(__dir, '../../data')
const DB_FILE  = join(DATA_DIR, 'transactions.json')
const TMP_FILE = DB_FILE + '.tmp'

// ─── TTL config ───────────────────────────────────────────────────────────────

const PENDING_TTL_MS  = 2  * 60 * 60 * 1000  // 2 hours — time to complete payment
const CONSUMED_TTL_MS = 24 * 60 * 60 * 1000  // 24 hours — keep consumed for audit

// ─── Internal I/O ─────────────────────────────────────────────────────────────

function ensureDataDir() {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true })
  }
}

/** Read all transactions from disk. Returns { transactions: {} } */
function readDB() {
  ensureDataDir()
  if (!existsSync(DB_FILE)) {
    return { version: 1, transactions: {} }
  }
  try {
    const raw = readFileSync(DB_FILE, 'utf8')
    return JSON.parse(raw)
  } catch (err) {
    console.error('[PaymentDB] Read error, returning empty DB:', err.message)
    return { version: 1, transactions: {} }
  }
}

/**
 * Atomically write DB to disk.
 * Write to .tmp first, then rename — guarantees no partial writes.
 */
function writeDB(db) {
  ensureDataDir()
  try {
    writeFileSync(TMP_FILE, JSON.stringify(db, null, 2), 'utf8')
    renameSync(TMP_FILE, DB_FILE)
  } catch (err) {
    console.error('[PaymentDB] Write error:', err.message)
    throw err  // propagate — callers must handle
  }
}

// ─── Public CRUD API ──────────────────────────────────────────────────────────

/**
 * Create a new pending transaction.
 * Called by POST /payment/initiate.
 *
 * @param {string} txRef  — unique reference string
 * @param {object} data   — { projectName, filesCount, amount, currency }
 * @returns {object} the stored transaction
 */
export function createTransaction(txRef, data) {
  const db = readDB()

  const transaction = {
    txRef,
    transactionId: null,
    projectName:   String(data.projectName || '').substring(0, 64),
    filesCount:    Number(data.filesCount) || 0,
    amount:        Number(data.amount),
    currency:      String(data.currency),
    status:        'pending',
    createdAt:     new Date().toISOString(),
    updatedAt:     new Date().toISOString(),
    verifiedAt:    null,
    consumedAt:    null,
    flwData:       null,
  }

  db.transactions[txRef] = transaction
  writeDB(db)

  console.log(`[PaymentDB] Created tx=${txRef} project=${transaction.projectName}`)
  return transaction
}

/**
 * Fetch a single transaction by txRef.
 * Returns null if not found or expired.
 */
export function getTransaction(txRef) {
  const db = readDB()
  const tx = db.transactions[txRef] || null
  if (!tx) return null

  // Auto-expire: pending transactions older than PENDING_TTL_MS
  if (tx.status === 'pending') {
    const age = Date.now() - new Date(tx.createdAt).getTime()
    if (age > PENDING_TTL_MS) {
      console.log(`[PaymentDB] Expired pending tx=${txRef} (age=${Math.round(age/60000)}min)`)
      delete db.transactions[txRef]
      writeDB(db)
      return null
    }
  }

  return tx
}

/**
 * Update fields on an existing transaction.
 * Always updates the updatedAt timestamp.
 *
 * @param {string} txRef
 * @param {object} updates  — any fields to merge
 * @returns {object|null} updated transaction, or null if not found
 */
export function updateTransaction(txRef, updates) {
  const db = readDB()
  const tx = db.transactions[txRef]
  if (!tx) return null

  const updated = {
    ...tx,
    ...updates,
    txRef,          // never overwrite the key
    updatedAt: new Date().toISOString(),
  }

  db.transactions[txRef] = updated
  writeDB(db)

  console.log(`[PaymentDB] Updated tx=${txRef} status=${updated.status}`)
  return updated
}

/**
 * Permanently delete a transaction from storage.
 * Called for cleanup / GDPR erasure requests.
 */
export function deleteTransaction(txRef) {
  const db = readDB()
  if (!db.transactions[txRef]) return false
  delete db.transactions[txRef]
  writeDB(db)
  console.log(`[PaymentDB] Deleted tx=${txRef}`)
  return true
}

/**
 * Find a transaction by Flutterwave's transactionId (not txRef).
 * Needed by the webhook handler which receives transactionId.
 */
export function findByTransactionId(transactionId) {
  const db = readDB()
  const tid = String(transactionId)
  return Object.values(db.transactions).find(tx => tx.transactionId === tid) || null
}

/**
 * Return all transactions (for admin/stats purposes).
 */
export function getAllTransactions() {
  const db = readDB()
  return Object.values(db.transactions)
}

// ─── Maintenance ──────────────────────────────────────────────────────────────

/**
 * Remove expired/consumed transactions from the file.
 * Run periodically by the payment route.
 */
export function pruneExpiredTransactions() {
  const db   = readDB()
  const now  = Date.now()
  let pruned = 0

  for (const [txRef, tx] of Object.entries(db.transactions)) {
    const age = now - new Date(tx.createdAt).getTime()

    // Remove pending transactions older than PENDING_TTL_MS
    if (tx.status === 'pending' && age > PENDING_TTL_MS) {
      delete db.transactions[txRef]
      pruned++
      continue
    }

    // Remove consumed/failed transactions older than CONSUMED_TTL_MS
    if ((tx.status === 'consumed' || tx.status === 'failed') && age > CONSUMED_TTL_MS) {
      delete db.transactions[txRef]
      pruned++
      continue
    }
  }

  if (pruned > 0) {
    writeDB(db)
    console.log(`[PaymentDB] Pruned ${pruned} expired transactions`)
  }

  return pruned
}
