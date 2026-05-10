/**
 * Lippid Stats Route
 * GET /stats — returns live dashboard stats
 */

import { Router } from 'express'
import { getStats } from '../services/stats.js'
import { rateLimit } from 'express-rate-limit'

const router = Router()

const statsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  message: { error: 'Too many stats requests.' },
  standardHeaders: true,
  legacyHeaders: false,
})

router.get('/', statsLimiter, (_req, res) => {
  try {
    const stats = getStats()

    // Compute derived metrics
    const successRate = stats.payments.total > 0
      ? Math.round((stats.payments.successful / stats.payments.total) * 100)
      : 0

    res.json({
      ok: true,
      ts: new Date().toISOString(),
      payments: {
        total: stats.payments.total,
        successful: stats.payments.successful,
        failed: stats.payments.failed,
        pending: stats.payments.pending,
        successRate: `${successRate}%`,
      },
      downloads: {
        total: stats.downloads.total,
        paid: stats.downloads.paid,
      },
      projects: {
        total: stats.projects.total,
        byType: stats.projects.byType,
      },
      revenue: {
        totalNGN: stats.revenue.totalNGN,
        formatted: `NGN ${stats.revenue.totalNGN.toLocaleString()}`,
      },
      recentActivity: stats.recentActivity.slice(0, 10),
    })
  } catch (err) {
    console.error('[Stats] Error:', err.message)
    res.status(500).json({ ok: false, error: 'Could not load stats' })
  }
})

export default router
