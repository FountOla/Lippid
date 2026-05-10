/**
 * Lippid Stats Service
 * Tracks payments, downloads, and projects in a persistent JSON file.
 * Swap readStats/writeStats for MongoDB in production.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dir = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(__dir, '../../data')
const STATS_FILE = join(DATA_DIR, 'stats.json')

const DEFAULT_STATS = {
  payments: {
    total: 0,
    successful: 0,
    failed: 0,
    pending: 0,
  },
  downloads: {
    total: 0,
    paid: 0,
  },
  projects: {
    total: 0,
    byType: { react: 0, node: 0, html: 0, python: 0, unknown: 0 },
  },
  revenue: {
    totalNGN: 0,
  },
  recentActivity: [], // last 20 events
}

// ─── I/O ─────────────────────────────────────────────────────────────────────

function ensureDataDir() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })
}

export function readStats() {
  try {
    ensureDataDir()
    if (!existsSync(STATS_FILE)) {
      writeFileSync(STATS_FILE, JSON.stringify(DEFAULT_STATS, null, 2))
      return { ...DEFAULT_STATS }
    }
    const raw = readFileSync(STATS_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    // Deep merge with defaults to handle new fields added over time
    return deepMerge({ ...DEFAULT_STATS }, parsed)
  } catch (err) {
    console.error('[Stats] Read error:', err.message)
    return { ...DEFAULT_STATS }
  }
}

function writeStats(stats) {
  try {
    ensureDataDir()
    writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2))
  } catch (err) {
    console.error('[Stats] Write error:', err.message)
  }
}

// ─── Mutation helpers ─────────────────────────────────────────────────────────

function addActivity(stats, event) {
  const entry = { ...event, ts: new Date().toISOString() }
  stats.recentActivity = [entry, ...stats.recentActivity].slice(0, 20)
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Record a payment attempt (before Flutterwave checkout opens)
 */
export function recordPaymentAttempt({ txRef, projectName, amount, currency }) {
  const stats = readStats()
  stats.payments.total += 1
  stats.payments.pending += 1
  addActivity(stats, { type: 'payment_attempt', txRef, projectName, amount, currency })
  writeStats(stats)
}

/**
 * Record a successful verified payment
 */
export function recordPaymentSuccess({ transactionId, txRef, amount, currency, projectName }) {
  const stats = readStats()
  stats.payments.successful += 1
  if (stats.payments.pending > 0) stats.payments.pending -= 1
  stats.revenue.totalNGN += Number(amount) || 0
  addActivity(stats, { type: 'payment_success', transactionId, txRef, amount, currency, projectName })
  writeStats(stats)
}

/**
 * Record a failed payment verification
 */
export function recordPaymentFailure({ txRef, reason, projectName }) {
  const stats = readStats()
  stats.payments.failed += 1
  if (stats.payments.pending > 0) stats.payments.pending -= 1
  addActivity(stats, { type: 'payment_failed', txRef, reason, projectName })
  writeStats(stats)
}

/**
 * Record a ZIP download (after payment verified)
 */
export function recordDownload({ projectName, projectType, fileCount, transactionId }) {
  const stats = readStats()
  stats.downloads.total += 1
  stats.downloads.paid += 1
  stats.projects.total += 1

  const type = projectType || 'unknown'
  if (type in stats.projects.byType) {
    stats.projects.byType[type] += 1
  } else {
    stats.projects.byType[type] = 1
  }

  addActivity(stats, { type: 'download', projectName, projectType: type, fileCount, transactionId })
  writeStats(stats)
}

/**
 * Get current stats snapshot
 */
export function getStats() {
  return readStats()
}

// ─── Utility ──────────────────────────────────────────────────────────────────

function deepMerge(target, source) {
  for (const key of Object.keys(source)) {
    if (
      source[key] !== null &&
      typeof source[key] === 'object' &&
      !Array.isArray(source[key]) &&
      key in target
    ) {
      target[key] = deepMerge({ ...target[key] }, source[key])
    } else {
      target[key] = source[key]
    }
  }
  return target
}
