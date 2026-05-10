/**
 * Lippid PreviewPanel — Hybrid Preview (Instant + Build + Dev)
 * v3.0 — Added maximize/fullscreen (CSS fixed overlay, Option 1)
 */

import React, { useState, useEffect, useRef } from 'react'
import PreviewFrame from './PreviewFrame.jsx'

const MODE_META = {
  instant: { icon: '⚡', label: 'Instant Preview', color: '#10b981', bg: '#10b98115', border: '#10b98130' },
  build:   { icon: '🔨', label: 'Build Preview',   color: '#3b82f6', bg: '#3b82f615', border: '#3b82f630' },
  dev:     { icon: '🚀', label: 'Dev Server',       color: '#8b5cf6', bg: '#8b5cf615', border: '#8b5cf630' },
}

const STEPS = {
  idle:        { label: '',                         pct: 0   },
  analyzing:   { label: 'Analyzing project…',      pct: 10  },
  creating:    { label: 'Setting up environment…', pct: 20  },
  writing:     { label: 'Writing files…',           pct: 30  },
  installing:  { label: 'Installing dependencies…',pct: 50  },
  building:    { label: 'Building project…',        pct: 70  },
  starting:    { label: 'Starting dev server…',    pct: 80  },
  serving:     { label: 'Starting preview server…',pct: 85  },
  ready:       { label: 'Preview ready!',           pct: 100 },
  error:       { label: 'Preview failed',           pct: 0   },
}

export default function PreviewPanel({
  files,
  previewData,
  previewMode,
  previewStatus,
  previewUrl,
  previewStep,
  previewLogs,
  previewError,
  projectType,
  selectedFile,
  onSelectFile,
  isLoading,
}) {
  const [activeTab,  setActiveTab]  = useState('preview')
  const [showLogs,   setShowLogs]   = useState(false)
  const [maximized,  setMaximized]  = useState(false)
  const logsRef = useRef(null)

  // Auto-scroll logs
  useEffect(() => {
    if (logsRef.current) logsRef.current.scrollTop = logsRef.current.scrollHeight
  }, [previewLogs])

  // Switch to preview tab when ready
  useEffect(() => {
    if (previewStatus === 'ready') setActiveTab('preview')
  }, [previewStatus])

  // Close maximized view with Escape key
  useEffect(() => {
    if (!maximized) return
    const handler = (e) => { if (e.key === 'Escape') setMaximized(false) }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [maximized])

  const selectedFileData = files.find(f => f.path === selectedFile)
  const mode      = previewMode || (previewData ? 'instant' : null)
  const modeMeta  = mode ? MODE_META[mode] : null
  const step      = STEPS[previewStep] || STEPS.idle
  const isBuilding = ['creating','writing','installing','building','starting','serving'].includes(previewStep)
  const hasPreview = previewStatus === 'ready' && (previewData || previewUrl)

  // ── Shared header (used in both normal and maximized views) ─────────────────
  const Header = ({ inMaximized = false }) => (
    <div className="preview-header">
      <div className="preview-header-left">
        {!inMaximized && <span className="panel-label">OUTPUT</span>}
        {!inMaximized && <span className="panel-title">LIVE PREVIEW</span>}

        {modeMeta && (
          <span style={{
            fontSize: 9, padding: '2px 8px', borderRadius: 100,
            background: modeMeta.bg, border: `1px solid ${modeMeta.border}`,
            color: modeMeta.color, letterSpacing: '0.04em',
            whiteSpace: 'nowrap', fontWeight: 600,
          }}>
            {modeMeta.icon} {modeMeta.label.toUpperCase()}
          </span>
        )}

        {previewData?.simplified && mode === 'instant' && activeTab === 'preview' && (
          <span style={{
            fontSize: 9, padding: '2px 7px', borderRadius: 100,
            background: '#f59e0b12', border: '1px solid #f59e0b30',
            color: '#fbbf24', letterSpacing: '0.04em', whiteSpace: 'nowrap',
          }}>
            ⚠ SIMPLIFIED
          </span>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {/* Logs toggle (build/dev only) */}
        {(mode === 'build' || mode === 'dev') && previewLogs?.length > 0 && (
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowLogs(v => !v)}
            style={{ fontSize: 10, padding: '2px 8px', color: showLogs ? 'var(--accent-cyan)' : undefined }}
          >
            {showLogs ? '▾ hide logs' : '▸ logs'}
          </button>
        )}

        {/* Tabs (normal view only) */}
        {!inMaximized && files.length > 0 && (
          <div className="preview-tabs">
            <button
              className={`preview-tab ${activeTab === 'preview' ? 'preview-tab-active' : ''}`}
              onClick={() => setActiveTab('preview')}
            >Preview</button>
            <button
              className={`preview-tab ${activeTab === 'code' ? 'preview-tab-active' : ''}`}
              onClick={() => setActiveTab('code')}
            >Code</button>
          </div>
        )}

        {/* ── Maximize / Restore button ── */}
        {hasPreview && activeTab === 'preview' && (
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setMaximized(v => !v)}
            title={maximized ? 'Restore (Esc)' : 'Maximize preview'}
            style={{ fontSize: 12, padding: '2px 7px', lineHeight: 1 }}
          >
            {maximized ? '⊡' : '⊞'}
          </button>
        )}

        {/* Close button when maximized */}
        {inMaximized && (
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setMaximized(false)}
            title="Restore (Esc)"
            style={{ fontSize: 12, padding: '2px 8px' }}
          >
            ✕ Restore
          </button>
        )}
      </div>
    </div>
  )

  // ── Preview content renderer ─────────────────────────────────────────────────
  const PreviewContent = () => (
    <>
      {/* Progress bar */}
      {isBuilding && (
        <div style={{ flexShrink: 0, height: 2, background: 'var(--border)' }}>
          <div style={{
            height: '100%', width: `${step.pct}%`,
            background: modeMeta?.color || 'var(--accent-blue)',
            transition: 'width 0.6s ease',
          }} />
        </div>
      )}

      {/* Log output */}
      {showLogs && previewLogs?.length > 0 && (
        <div ref={logsRef} style={{
          flexShrink: 0, maxHeight: 140, overflowY: 'auto',
          background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)',
          padding: '6px 10px', fontFamily: 'var(--font-mono)', fontSize: 10,
          lineHeight: 1.6, color: 'var(--text-muted)',
        }}>
          {previewLogs.map((log, i) => (
            <div key={i} style={{ color: /error/i.test(log) ? 'var(--accent-red)' : undefined }}>
              {log}
            </div>
          ))}
        </div>
      )}

      {/* Content */}
      <div className="preview-content">
        {(isLoading || isBuilding) && activeTab === 'preview' && (
          <BuildingState step={previewStep} message={step.label} modeMeta={modeMeta} logs={previewLogs} />
        )}
        {previewStatus === 'error' && activeTab === 'preview' && (
          <ErrorState error={previewError} logs={previewLogs} />
        )}
        {previewStatus === 'ready' && mode === 'instant' && previewData && activeTab === 'preview' && (
          <PreviewFrame content={previewData.content} type="srcdoc" simplified={previewData.simplified} fallback={previewData.fallback} />
        )}
        {previewStatus === 'ready' && (mode === 'build' || mode === 'dev') && previewUrl && activeTab === 'preview' && (
          <PreviewFrame src={previewUrl} type="url" mode={mode} />
        )}
        {!isLoading && !isBuilding && previewStatus !== 'error' && !previewData && !previewUrl && activeTab === 'preview' && (
          <EmptyState />
        )}
        {activeTab === 'code' && (
          <CodeView files={files} selectedFile={selectedFile} selectedFileData={selectedFileData} onSelectFile={onSelectFile} />
        )}
      </div>
    </>
  )

  return (
    <>
      {/* ── Normal panel ── */}
      <div className="preview-panel" style={{ visibility: maximized ? 'hidden' : 'visible' }}>
        <Header />
        <PreviewContent />
      </div>

      {/* ── Maximized overlay (CSS fixed, no rerender of iframe) ── */}
      {maximized && (
        <div style={{
          position: 'fixed',
          inset: 0,
          zIndex: 500,
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-primary)',
          // Slide-in animation
          animation: 'previewMaximize 0.18s ease',
        }}>
          <Header inMaximized />
          <PreviewContent />
        </div>
      )}

      <style>{`
        .preview-panel {
          display: flex;
          flex-direction: column;
          height: 100%;
          overflow: hidden;
        }
        .preview-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 12px;
          border-bottom: 1px solid var(--border);
          background: var(--bg-card);
          flex-shrink: 0;
        }
        .preview-header-left {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .preview-tabs {
          display: flex;
          gap: 2px;
          background: var(--bg-elevated);
          padding: 2px;
          border-radius: var(--radius-sm);
          border: 1px solid var(--border);
        }
        .preview-tab {
          padding: 3px 10px;
          font-size: 11px;
          font-family: var(--font-mono);
          font-weight: 500;
          border: none;
          background: transparent;
          color: var(--text-muted);
          cursor: pointer;
          border-radius: 3px;
          transition: all 0.15s;
        }
        .preview-tab:hover { color: var(--text-primary); }
        .preview-tab-active {
          background: var(--bg-card);
          color: var(--text-primary);
          border: 1px solid var(--border);
        }
        .preview-content {
          flex: 1;
          overflow: hidden;
          position: relative;
          background: var(--bg-primary);
        }
        @keyframes previewMaximize {
          from { opacity: 0; transform: scale(0.98); }
          to   { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </>
  )
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function BuildingState({ step, message, modeMeta, logs }) {
  const lastLog = logs?.slice(-1)[0] || ''
  return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', height:'100%', gap:16, padding:'2rem' }}>
      <div style={{
        width:48, height:48, borderRadius:'50%',
        background: modeMeta?.bg || '#3b82f615',
        border: `1px solid ${modeMeta?.border || '#3b82f630'}`,
        display:'flex', alignItems:'center', justifyContent:'center',
        fontSize:22, animation:'previewPulse 2s ease infinite',
      }}>
        {modeMeta?.icon || '⚡'}
      </div>
      <div style={{ fontSize:13, fontWeight:600, color:'var(--text-primary)', textAlign:'center' }}>
        {message || 'Preparing preview…'}
      </div>
      {lastLog && (
        <div style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'var(--font-mono)', maxWidth:320, textAlign:'center', wordBreak:'break-all' }}>
          {lastLog}
        </div>
      )}
      <style>{`@keyframes previewPulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:.7;transform:scale(.95)} }`}</style>
    </div>
  )
}

function ErrorState({ error, logs }) {
  const [showFull, setShowFull] = useState(false)
  return (
    <div style={{ padding:'1.5rem', height:'100%', overflowY:'auto' }}>
      <div style={{ background:'#ef444410', border:'1px solid #ef444430', borderRadius:8, padding:'12px 14px', marginBottom:12 }}>
        <div style={{ fontSize:12, fontWeight:600, color:'var(--accent-red)', marginBottom:6 }}>⚠ Preview Error</div>
        <div style={{ fontSize:11, color:'var(--accent-red)', fontFamily:'var(--font-mono)', lineHeight:1.6 }}>{error}</div>
      </div>
      {logs?.length > 0 && (
        <div>
          <button onClick={() => setShowFull(v => !v)} style={{ fontSize:10, color:'var(--text-muted)', background:'none', border:'none', cursor:'pointer', padding:0, marginBottom:6 }}>
            {showFull ? '▾ hide logs' : '▸ show build logs'}
          </button>
          {showFull && (
            <div style={{ background:'var(--bg-secondary)', border:'1px solid var(--border)', borderRadius:6, padding:'8px 10px', fontFamily:'var(--font-mono)', fontSize:10, lineHeight:1.7, color:'var(--text-muted)', maxHeight:300, overflowY:'auto', whiteSpace:'pre-wrap' }}>
              {logs.join('\n')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function EmptyState() {
  return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', height:'100%', gap:12, padding:'2rem', textAlign:'center' }}>
      <div style={{ fontSize:32, color:'var(--text-muted)', opacity:0.5 }}>◫</div>
      <div style={{ fontSize:14, fontWeight:600, color:'var(--text-secondary)' }}>Preview will appear here</div>
      <div style={{ fontSize:12, color:'var(--text-muted)', maxWidth:280, lineHeight:1.5 }}>
        Paste your FILE/CODE/END input and click Build Project
      </div>
      <div style={{ background:'var(--bg-card)', border:'1px solid var(--border)', borderRadius:'var(--radius-md)', padding:'10px 14px', textAlign:'left', fontSize:11, lineHeight:1.8, marginTop:8 }}>
        <div style={{ fontFamily:'var(--font-mono)' }}>
          <span style={{ color:'var(--accent-blue)', fontWeight:600 }}>FILE:</span>
          <span style={{ color:'var(--accent-cyan)' }}> src/App.jsx</span>
        </div>
        <div style={{ fontFamily:'var(--font-mono)', color:'var(--accent-blue)', fontWeight:600 }}>CODE:</div>
        <div style={{ fontFamily:'var(--font-mono)', color:'var(--text-secondary)' }}>export default function App() {'{'}</div>
        <div style={{ fontFamily:'var(--font-mono)', color:'var(--text-secondary)' }}>{'  return <h1>Hello</h1>'}</div>
        <div style={{ fontFamily:'var(--font-mono)', color:'var(--text-secondary)' }}>{'}'}</div>
        <div style={{ fontFamily:'var(--font-mono)', color:'var(--accent-blue)', fontWeight:600 }}>END</div>
      </div>
    </div>
  )
}

function CodeView({ files, selectedFile, selectedFileData, onSelectFile }) {
  if (!selectedFileData) {
    return (
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100%' }}>
        <span style={{ color:'var(--text-muted)', fontSize:12 }}>Select a file from the project tree to view its contents</span>
      </div>
    )
  }
  return (
    <div style={{ height:'100%', display:'flex', flexDirection:'column', overflow:'hidden' }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'8px 12px', borderBottom:'1px solid var(--border)', background:'var(--bg-card)', flexShrink:0 }}>
        <span style={{ fontSize:11, color:'var(--accent-cyan)', fontFamily:'var(--font-mono)' }}>{selectedFileData.path}</span>
        <span className={`badge badge-${getLangBadge(selectedFileData.language)}`}>{selectedFileData.language}</span>
      </div>
      <pre style={{ flex:1, overflow:'auto', padding:12, margin:0, fontSize:11, lineHeight:1.6, color:'var(--text-secondary)', whiteSpace:'pre', fontFamily:'var(--font-mono)' }}>
        <code>{selectedFileData.content}</code>
      </pre>
    </div>
  )
}

function getLangBadge(lang) {
  const m = { javascript:'amber', jsx:'cyan', typescript:'blue', tsx:'blue', python:'amber', html:'amber', css:'blue', json:'green', markdown:'blue' }
  return m[lang] || 'blue'
}
