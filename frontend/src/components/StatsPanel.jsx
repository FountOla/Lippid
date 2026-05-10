/**
 * Lippid StatsPanel
 * Polls GET /stats and displays live payment, download, and project metrics.
 */

import React, { useState, useEffect } from 'react'

const API_BASE = import.meta.env.VITE_API_URL || '/api'
const POLL_INTERVAL = 15_000 // refresh every 15s

export default function StatsPanel({ onClose }) {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [lastUpdated, setLastUpdated] = useState(null)

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/stats`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      setStats(data)
      setLastUpdated(new Date())
      setError(null)
    } catch (err) {
      setError('Could not load stats: ' + err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchStats()
    const interval = setInterval(fetchStats, POLL_INTERVAL)
    return () => clearInterval(interval)
  }, [fetchStats])

  return (
    <div className="stats-panel">
      <div className="sp-header">
        <div className="sp-title-row">
          <span className="sp-icon">📊</span>
          <span className="sp-title">LIPPID STATS</span>
          {lastUpdated && (
            <span className="sp-timestamp">
              updated {lastUpdated.toLocaleTimeString()}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button className="btn btn-ghost btn-sm" onClick={fetchStats}>↻ refresh</button>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
        </div>
      </div>

      <div className="sp-body">
        {loading && (
          <div className="sp-loading">
            <div className="sp-spinner" />
            <span>Loading stats...</span>
          </div>
        )}

        {error && !loading && (
          <div className="sp-error">
            ⚠ {error}
            <button className="btn btn-ghost btn-sm" onClick={fetchStats} style={{ marginLeft: 8 }}>
              Retry
            </button>
          </div>
        )}

        {stats && !loading && (
          <div className="sp-grid">
            {/* Payments */}
            <div className="sp-section">
              <div className="sp-section-title">💳 Payments</div>
              <div className="sp-metrics">
                <Metric label="Total Attempts" value={stats.payments.total} color="blue" />
                <Metric label="Successful" value={stats.payments.successful} color="green" />
                <Metric label="Failed" value={stats.payments.failed} color="red" />
                <Metric label="Success Rate" value={stats.payments.successRate} color="cyan" />
              </div>
            </div>

            {/* Revenue */}
            <div className="sp-section">
              <div className="sp-section-title">💰 Revenue</div>
              <div className="sp-metrics">
                <Metric label="Total Revenue" value={stats.revenue.formatted} color="green" large />
              </div>
            </div>

            {/* Downloads */}
            <div className="sp-section">
              <div className="sp-section-title">📦 Downloads</div>
              <div className="sp-metrics">
                <Metric label="Total Downloads" value={stats.downloads.total} color="blue" />
                <Metric label="Paid Downloads" value={stats.downloads.paid} color="green" />
              </div>
            </div>

            {/* Projects */}
            <div className="sp-section">
              <div className="sp-section-title">⬡ Projects Generated</div>
              <div className="sp-metrics">
                <Metric label="Total" value={stats.projects.total} color="cyan" />
                {Object.entries(stats.projects.byType || {}).map(([type, count]) => (
                  count > 0 && (
                    <Metric key={type} label={type} value={count} color={typeColor(type)} />
                  )
                ))}
              </div>
            </div>

            {/* Recent Activity */}
            {stats.recentActivity && stats.recentActivity.length > 0 && (
              <div className="sp-section sp-section-full">
                <div className="sp-section-title">⚡ Recent Activity</div>
                <div className="sp-activity">
                  {stats.recentActivity.map((event, i) => (
                    <ActivityRow key={i} event={event} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <style>{`
        .stats-panel {
          background: var(--bg-secondary);
          border-bottom: 1px solid var(--border);
          flex-shrink: 0;
          max-height: 320px;
          overflow-y: auto;
        }
        .sp-header {
          display: flex; align-items: center; justify-content: space-between;
          padding: 10px 16px; background: var(--bg-card);
          border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 1;
        }
        .sp-title-row { display: flex; align-items: center; gap: 8px; }
        .sp-icon { font-size: 14px; }
        .sp-title { font-size: 11px; font-weight: 700; letter-spacing: 0.1em; color: var(--text-secondary); }
        .sp-timestamp { font-size: 10px; color: var(--text-muted); }
        .sp-body { padding: 12px 16px; }
        .sp-loading {
          display: flex; align-items: center; gap: 8px;
          font-size: 12px; color: var(--text-muted); padding: 8px 0;
        }
        .sp-spinner {
          width: 14px; height: 14px;
          border: 2px solid var(--border); border-top-color: var(--accent-blue);
          border-radius: 50%; animation: spSpin 0.8s linear infinite;
        }
        @keyframes spSpin { to { transform: rotate(360deg); } }
        .sp-error {
          display: flex; align-items: center;
          font-size: 11px; color: var(--accent-red); padding: 6px 0;
        }
        .sp-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
          gap: 12px;
        }
        .sp-section {
          background: var(--bg-card); border: 1px solid var(--border);
          border-radius: var(--radius-md); padding: 10px 12px;
        }
        .sp-section-full { grid-column: 1 / -1; }
        .sp-section-title {
          font-size: 10px; font-weight: 600; color: var(--text-muted);
          letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 8px;
        }
        .sp-metrics { display: flex; flex-wrap: wrap; gap: 8px; }
        .sp-activity { display: flex; flex-direction: column; gap: 4px; }
      `}</style>
    </div>
  )
}

function Metric({ label, value, color, large }) {
  const colorMap = {
    blue: 'var(--accent-blue)', green: 'var(--accent-green)',
    red: 'var(--accent-red)', cyan: 'var(--accent-cyan)', amber: 'var(--accent-amber)',
  }
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 2,
      minWidth: large ? '100%' : 80,
    }}>
      <span style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>{label}</span>
      <span style={{
        fontSize: large ? 18 : 15, fontWeight: 700,
        color: colorMap[color] || 'var(--text-primary)',
        letterSpacing: '-0.01em',
      }}>
        {value ?? '—'}
      </span>
    </div>
  )
}

function ActivityRow({ event }) {
  const icons = {
    payment_attempt: { icon: '→', color: 'var(--text-muted)' },
    payment_success: { icon: '✓', color: 'var(--accent-green)' },
    payment_failed:  { icon: '✕', color: 'var(--accent-red)' },
    download:        { icon: '↓', color: 'var(--accent-blue)' },
  }
  const { icon, color } = icons[event.type] || { icon: '·', color: 'var(--text-muted)' }
  const time = event.ts ? new Date(event.ts).toLocaleTimeString() : ''

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0',
      borderBottom: '1px solid var(--border)', fontSize: 11,
    }}>
      <span style={{ color, fontWeight: 700, width: 12, textAlign: 'center', flexShrink: 0 }}>{icon}</span>
      <span style={{ color: 'var(--text-muted)', flex: 1 }}>
        {event.type.replace(/_/g, ' ')}
        {event.projectName ? ` · ${event.projectName}` : ''}
        {event.amount ? ` · ${event.currency} ${event.amount}` : ''}
      </span>
      <span style={{ color: 'var(--text-muted)', fontSize: 10, flexShrink: 0 }}>{time}</span>
    </div>
  )
}

function typeColor(type) {
  return { react: 'cyan', node: 'green', html: 'amber', python: 'amber' }[type] || 'blue'
}
