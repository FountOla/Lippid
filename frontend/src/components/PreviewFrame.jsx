/**
 * PreviewFrame — renders either:
 *   srcdoc (instant/CodePen mode)  → sandbox="allow-scripts allow-forms allow-modals allow-popups"
 *   src URL (build/dev mode)       → no sandbox (full browsing context)
 */

import React, { useRef, useEffect, useState } from 'react'

export default function PreviewFrame({ content, src, type, simplified, fallback, mode }) {
  const iframeRef = useRef(null)
  const [key, setKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [srcError, setSrcError] = useState(false)

  useEffect(() => {
    setLoading(true)
    setSrcError(false)
    setKey(k => k + 1)
  }, [content, src])

  const handleLoad = () => setLoading(false)
  const handleError = () => { setLoading(false); setSrcError(true) }

  const handleRefresh = () => {
    setLoading(true)
    setSrcError(false)
    setKey(k => k + 1)
  }

  const isSrcdoc = type === 'srcdoc' || !!content
  const isUrl    = type === 'url' || !!src

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Toolbar */}
      {(simplified || isUrl) && !fallback && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '4px 10px', background: 'var(--bg-elevated)',
          borderBottom: '1px solid var(--border)', flexShrink: 0,
        }}>
          {isUrl && src && (
            <span style={{ fontSize: 10, color: 'var(--text-muted)', flex: 1, fontFamily: 'var(--font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {src}
            </span>
          )}
          {isSrcdoc && simplified && (
            <span style={{ fontSize: 10, color: 'var(--text-muted)', flex: 1 }}>
              ⚛ Babel in-browser · CSS + interactive state supported
            </span>
          )}
          <button
            onClick={handleRefresh}
            className="btn btn-ghost btn-sm"
            style={{ fontSize: 10, padding: '2px 8px', flexShrink: 0 }}
          >
            ↻ Refresh
          </button>
        </div>
      )}

      {/* Loading overlay */}
      {loading && (
        <div style={{
          position: 'absolute',
          top: (simplified || isUrl) && !fallback ? 28 : 0,
          left: 0, right: 0, bottom: 0,
          background: 'var(--bg-primary)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', gap: 10, zIndex: 10, fontSize: 12,
          color: 'var(--text-muted)',
        }}>
          <div style={{
            width: 18, height: 18, border: '2px solid var(--border)',
            borderTopColor: 'var(--accent-blue)', borderRadius: '50%',
            animation: 'pfSpin 0.8s linear infinite',
          }} />
          Loading preview…
          <style>{`@keyframes pfSpin { to { transform:rotate(360deg); } }`}</style>
        </div>
      )}

      {/* URL not reachable error */}
      {srcError && isUrl && (
        <div style={{
          position: 'absolute', top: 28, left: 0, right: 0, bottom: 0,
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', gap: 12, background: 'var(--bg-primary)',
          padding: '2rem', textAlign: 'center',
        }}>
          <div style={{ fontSize: 24, color: 'var(--accent-amber)' }}>⚠</div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>
            Preview server not reachable
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 240, lineHeight: 1.6 }}>
            The preview server may still be starting. Try refreshing in a few seconds.
          </div>
          <button className="btn btn-primary btn-sm" onClick={handleRefresh}>
            ↻ Retry
          </button>
        </div>
      )}

      {/* The iframe */}
      {isSrcdoc && content && (
        <iframe
          key={key}
          ref={iframeRef}
          onLoad={handleLoad}
          srcDoc={content}
          sandbox="allow-scripts allow-forms allow-modals allow-popups"
          title="Project Preview"
          style={{
            flex: 1, border: 'none', background: '#ffffff',
            opacity: loading ? 0 : 1, transition: 'opacity 0.25s',
          }}
        />
      )}

      {isUrl && src && !srcError && (
        <iframe
          key={key}
          ref={iframeRef}
          onLoad={handleLoad}
          onError={handleError}
          src={src}
          title="Project Preview"
          allow="*"
          style={{
            flex: 1, border: 'none', background: '#ffffff',
            opacity: loading ? 0 : 1, transition: 'opacity 0.25s',
          }}
        />
      )}
    </div>
  )
}
