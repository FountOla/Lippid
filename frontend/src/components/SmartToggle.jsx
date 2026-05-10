import React from 'react'

export default function SmartToggle({ enabled, onChange, isRunning }) {
  return (
    <div className={`smart-toggle ${enabled ? 'st-enabled' : ''}`}>
      <div className="st-info">
        <span className="st-icon">⚡</span>
        <div className="st-text">
          <span className="st-title">Smart Mode</span>
          <span className="st-desc">
            {isRunning
              ? 'Analyzing and fixing...'
              : enabled
              ? 'Fix indentation · Generate missing files · Detect structure'
              : 'Enable to auto-fix and optimize your project'}
          </span>
        </div>
      </div>

      <button
        className={`st-switch ${enabled ? 'st-switch-on' : ''}`}
        onClick={() => onChange(!enabled)}
        disabled={isRunning}
        aria-label="Toggle Smart Mode"
        role="switch"
        aria-checked={enabled}
      >
        <span className="st-knob" />
      </button>

      <style>{`
        .smart-toggle {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 10px 12px;
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: var(--radius-md);
          transition: all 0.2s;
        }
        .st-enabled {
          border-color: #3b82f640;
          background: #3b82f608;
        }
        .st-info {
          display: flex;
          align-items: flex-start;
          gap: 8px;
        }
        .st-icon {
          font-size: 14px;
          margin-top: 1px;
          filter: ${enabled ? 'none' : 'grayscale(1)'};
          transition: filter 0.2s;
        }
        .st-text {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .st-title {
          font-size: 12px;
          font-weight: 600;
          color: var(--text-primary);
        }
        .st-desc {
          font-size: 10px;
          color: var(--text-muted);
          line-height: 1.4;
        }
        .st-switch {
          flex-shrink: 0;
          width: 36px;
          height: 20px;
          border-radius: 100px;
          border: 1px solid var(--border);
          background: var(--bg-elevated);
          cursor: pointer;
          position: relative;
          transition: all 0.2s;
          padding: 0;
        }
        .st-switch:disabled { opacity: 0.5; cursor: not-allowed; }
        .st-switch-on {
          background: var(--accent-blue);
          border-color: var(--accent-blue);
        }
        .st-knob {
          position: absolute;
          top: 2px;
          left: 2px;
          width: 14px;
          height: 14px;
          border-radius: 50%;
          background: var(--text-muted);
          transition: all 0.2s;
        }
        .st-switch-on .st-knob {
          left: 18px;
          background: #fff;
        }
      `}</style>
    </div>
  )
}
