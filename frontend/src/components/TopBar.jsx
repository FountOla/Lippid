/**
 * Lippid TopBar
 * Stats button removed — stats accessed via backend /stats endpoint directly
 */
import React from 'react'

export default function TopBar({ filesCount, projectType }) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="logo">
          <span className="logo-icon">⬡</span>
          <span className="logo-text">
            <span className="logo-main">Lippid</span>
            <span className="logo-sub">Smart Builder</span>
          </span>
        </div>
        {projectType && projectType !== 'unknown' && (
          <span className={`badge badge-${getTypeColor(projectType)}`}>
            {projectType.toUpperCase()}
          </span>
        )}
        {filesCount > 0 && (
          <span className="badge badge-blue">{filesCount} file{filesCount !== 1 ? 's' : ''}</span>
        )}
      </div>

      <div className="topbar-right">
        <a
          href="/docs/lippid-guide.pdf"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost btn-sm"
          style={{ gap: 6 }}
        >
          <span>📖</span>
          How to use
        </a>
        <div className="topbar-divider" />
        <span className="topbar-version">v2.3</span>
      </div>

      <style>{`
        .topbar {
          display: flex; align-items: center; justify-content: space-between;
          padding: 0 1.5rem; height: 52px;
          border-bottom: 1px solid var(--border);
          background: var(--bg-secondary);
          position: sticky; top: 0; z-index: 100;
          backdrop-filter: blur(8px);
        }
        .topbar-left  { display: flex; align-items: center; gap: 10px; }
        .topbar-right { display: flex; align-items: center; gap: 10px; }
        .logo         { display: flex; align-items: center; gap: 8px; }
        .logo-icon    { font-size: 20px; color: var(--accent-blue); line-height: 1; }
        .logo-text    { display: flex; flex-direction: column; line-height: 1.2; }
        .logo-main    { font-size: 14px; font-weight: 700; color: var(--text-primary); letter-spacing: -0.02em; }
        .logo-sub     { font-size: 9px; color: var(--text-muted); letter-spacing: 0.08em; text-transform: uppercase; }
        .topbar-divider { width: 1px; height: 16px; background: var(--border); }
        .topbar-version { font-size: 10px; color: var(--text-muted); letter-spacing: 0.05em; }
      `}</style>
    </header>
  )
}

function getTypeColor(type) {
  const map = { react:'cyan', node:'green', html:'amber', python:'amber', unknown:'blue' }
  return map[type] || 'blue'
}
