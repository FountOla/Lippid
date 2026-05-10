import React, { useState, useEffect, useRef } from 'react'
import { sanitizeProjectName } from '../utils/sanitize.js'

export default function ProjectName({ value, onChange, autoDetected }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const inputRef = useRef(null)

  useEffect(() => {
    setDraft(value)
  }, [value])

  useEffect(() => {
    if (editing) inputRef.current?.select()
  }, [editing])

  const handleConfirm = () => {
    const sanitized = sanitizeProjectName(draft || 'lippid-project')
    onChange(sanitized)
    setDraft(sanitized)
    setEditing(false)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleConfirm()
    if (e.key === 'Escape') {
      setDraft(value)
      setEditing(false)
    }
  }

  return (
    <div className="project-name">
      <span className="pn-label">PROJECT</span>

      {editing ? (
        <div className="pn-edit-row">
          <input
            ref={inputRef}
            className="pn-input"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={handleConfirm}
            maxLength={64}
            spellCheck={false}
          />
          <button className="btn btn-primary btn-sm" onMouseDown={handleConfirm}>✓</button>
          <button className="btn btn-ghost btn-sm" onMouseDown={() => { setDraft(value); setEditing(false) }}>✕</button>
        </div>
      ) : (
        <div className="pn-display-row" onClick={() => setEditing(true)}>
          <span className="pn-name">{value || 'lippid-project'}</span>
          {autoDetected && (
            <span className="pn-auto-badge">auto-detected</span>
          )}
          <span className="pn-edit-hint">✎</span>
        </div>
      )}

      <span className="pn-ext">.zip</span>

      <style>{`
        .project-name {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 12px;
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: var(--radius-md);
        }
        .pn-label {
          font-size: 9px;
          letter-spacing: 0.1em;
          color: var(--accent-green);
          background: var(--bg-elevated);
          padding: 2px 6px;
          border-radius: 2px;
          flex-shrink: 0;
        }
        .pn-display-row {
          display: flex;
          align-items: center;
          gap: 6px;
          flex: 1;
          cursor: pointer;
          padding: 2px 4px;
          border-radius: var(--radius-sm);
        }
        .pn-display-row:hover { background: var(--bg-hover); }
        .pn-name {
          font-size: 13px;
          font-weight: 600;
          color: var(--text-primary);
          letter-spacing: -0.01em;
        }
        .pn-auto-badge {
          font-size: 9px;
          color: var(--accent-green);
          background: #10b98110;
          border: 1px solid #10b98130;
          padding: 1px 5px;
          border-radius: 100px;
        }
        .pn-edit-hint {
          color: var(--text-muted);
          font-size: 12px;
          opacity: 0;
          transition: opacity 0.15s;
        }
        .pn-display-row:hover .pn-edit-hint { opacity: 1; }
        .pn-edit-row {
          display: flex;
          align-items: center;
          gap: 6px;
          flex: 1;
        }
        .pn-input {
          flex: 1;
          background: var(--bg-primary);
          border: 1px solid var(--accent-blue);
          border-radius: var(--radius-sm);
          padding: 4px 8px;
          color: var(--text-primary);
          font-family: var(--font-mono);
          font-size: 12px;
          outline: none;
          box-shadow: 0 0 0 2px #3b82f620;
        }
        .pn-ext {
          font-size: 12px;
          color: var(--text-muted);
          flex-shrink: 0;
        }
      `}</style>
    </div>
  )
}
