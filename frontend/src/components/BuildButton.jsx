/**
 * Lippid BuildButton  v2.1
 *
 * FIX: Added 'downloading' state and downloadError message display.
 * After a failed download, user sees the error + "Retry Download" option
 * without having to re-pay (token still valid within 30-min TTL).
 */
import React from 'react'

const STEPS = {
  idle:        null,
  parsing:     'Parsing files…',
  smart:       'Running Smart Mode…',
  preview:     'Generating preview…',
  ready:       'Ready for payment',
  paying:      'Opening payment…',
  building:    'Building ZIP…',
  downloading: 'Downloading…',
  done:        'Download complete!',
  error:       'Something went wrong',
}

export default function BuildButton({
  onClick,
  onRetryDownload,
  step,
  disabled,
  hasInput,
  hasErrors,
  filesCount,
  downloadError,
}) {
  const isLoading  = ['parsing', 'smart', 'preview', 'paying', 'building', 'downloading'].includes(step)
  const isReady    = step === 'ready'
  const isDone     = step === 'done'
  const isError    = step === 'error'

  const getLabel = () => {
    if (isDone)  return '✓ Downloaded!'
    if (isError) return '⚠ Try Again'
    if (isLoading) return STEPS[step]
    if (isReady) return 'Pay & Download ZIP'
    return 'Build Project'
  }

  const getIcon = () => {
    if (isDone)  return '✓'
    if (isReady) return '💳'
    if (isLoading) return null
    return '⬡'
  }

  return (
    <div className="build-btn-wrapper">
      <button
        className={`build-btn ${isReady ? 'build-btn-pay' : ''} ${isDone ? 'build-btn-done' : ''} ${isError ? 'build-btn-error' : ''}`}
        onClick={onClick}
        disabled={disabled || isLoading || (!hasInput && step === 'idle') || (hasErrors && step === 'idle')}
      >
        {isLoading && <span className="build-spinner" />}
        {!isLoading && <span className="build-btn-icon">{getIcon()}</span>}
        <span className="build-btn-label">{getLabel()}</span>
        {isReady && filesCount > 0 && (
          <span className="build-btn-count">{filesCount} files</span>
        )}
      </button>

      {/* Download failed — show error + retry option (token may still be valid) */}
      {isError && downloadError && (
        <div className="build-download-error">
          <div className="bde-message">⚠ {downloadError}</div>
          {onRetryDownload && (
            <button className="bde-retry" onClick={onRetryDownload}>
              ↻ Retry Download
            </button>
          )}
        </div>
      )}

      {hasErrors && step === 'idle' && (
        <div className="build-error-hint">Fix validation errors before building</div>
      )}

      {!hasInput && step === 'idle' && (
        <div className="build-hint">Paste FILE/CODE/END input to get started</div>
      )}

      <style>{`
        .build-btn-wrapper { display:flex; flex-direction:column; gap:6px; }
        .build-btn {
          display:flex; align-items:center; justify-content:center; gap:8px;
          width:100%; padding:12px 20px;
          border-radius:var(--radius-md); border:1px solid var(--accent-blue);
          background:var(--accent-blue); color:#fff;
          font-family:var(--font-mono); font-size:13px; font-weight:600;
          cursor:pointer; transition:all 0.2s; letter-spacing:0.02em;
          box-shadow:0 0 20px #3b82f620;
        }
        .build-btn:hover:not(:disabled) {
          background:#2563eb; border-color:#2563eb;
          box-shadow:0 0 30px #3b82f640,0 4px 20px #3b82f620;
          transform:translateY(-1px);
        }
        .build-btn:active:not(:disabled) { transform:translateY(0); }
        .build-btn:disabled { opacity:0.4; cursor:not-allowed; box-shadow:none; transform:none; }
        .build-btn-pay {
          background:linear-gradient(135deg,#1d4ed8,#2563eb);
          border-color:#3b82f6; box-shadow:0 0 30px #3b82f630;
          animation:pulse-glow 2s ease infinite;
        }
        .build-btn-done { background:var(--accent-green); border-color:var(--accent-green); box-shadow:0 0 20px #10b98130; }
        .build-btn-error { background:var(--accent-red); border-color:var(--accent-red); }
        .build-btn-icon { font-size:14px; }
        .build-btn-count { background:#ffffff20; padding:2px 8px; border-radius:100px; font-size:11px; }
        .build-spinner {
          width:16px; height:16px; border:2px solid #ffffff40; border-top-color:#fff;
          border-radius:50%; animation:spin 0.7s linear infinite; flex-shrink:0;
        }
        @keyframes spin { to { transform:rotate(360deg); } }
        .build-hint, .build-error-hint { text-align:center; font-size:10px; color:var(--text-muted); }
        .build-error-hint { color:var(--accent-red); }
        .build-download-error {
          background:#ef444410; border:1px solid #ef444430;
          border-radius:var(--radius-sm); padding:8px 10px;
          display:flex; flex-direction:column; gap:6px;
        }
        .bde-message { font-size:10px; color:var(--accent-red); line-height:1.4; }
        .bde-retry {
          font-size:10px; font-family:var(--font-mono); font-weight:600;
          background:none; border:1px solid var(--accent-red); color:var(--accent-red);
          padding:3px 8px; border-radius:3px; cursor:pointer; width:fit-content;
          transition:all 0.15s;
        }
        .bde-retry:hover { background:var(--accent-red); color:#fff; }
      `}</style>
    </div>
  )
}
