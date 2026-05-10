import React, { useState, useRef } from 'react'

const EXAMPLE_INPUT = `FILE: index.html
CODE:
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>My Project</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>Hello from Lippid!</h1>
  <p>This is my project.</p>
  <script src="app.js"></script>
</body>
</html>
END

FILE: style.css
CODE:
body {
  font-family: system-ui, sans-serif;
  max-width: 800px;
  margin: 2rem auto;
  background: #0a0a0a;
  color: #f0f4f8;
}
h1 { color: #3b82f6; }
END

FILE: app.js
CODE:
console.log('Project loaded!');
document.querySelector('h1').addEventListener('click', () => {
  alert('Hello from Lippid!');
});
END`

export default function Editor({ value, onChange, errors, warnings, onClear }) {
  const [showExample, setShowExample] = useState(false)
  const textareaRef = useRef(null)

  const handleLoadExample = () => {
    onChange(EXAMPLE_INPUT)
    setShowExample(false)
    textareaRef.current?.focus()
  }

  const lineCount = value ? value.split('\n').length : 0
  const charCount = value ? value.length : 0

  return (
    <div className="editor-panel">
      <div className="editor-header">
        <div className="editor-header-left">
          <span className="panel-label">INPUT</span>
          <span className="panel-title">CODE EDITOR</span>
          {value && (
            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
              {lineCount}L · {charCount}C
            </span>
          )}
        </div>
        <div className="editor-header-right">
          <button className="btn btn-ghost btn-sm" onClick={() => setShowExample(!showExample)}>
            {showExample ? '✕ close' : '💡 example'}
          </button>
          {value && (
            <button className="btn btn-ghost btn-sm btn-danger" onClick={onClear}>
              ✕ clear
            </button>
          )}
        </div>
      </div>

      {showExample && (
        <div className="example-hint">
          <div className="example-hint-header">
            <span style={{ color: 'var(--accent-cyan)' }}>📋 Input Format</span>
            <button className="btn btn-primary btn-sm" onClick={handleLoadExample}>
              Load Example
            </button>
          </div>
          <div className="format-rules">
            <div className="format-rule">
              <code>FILE: path/to/file.ext</code>
              <span>— declare file path</span>
            </div>
            <div className="format-rule">
              <code>CODE:</code>
              <span>— start code block</span>
            </div>
            <div className="format-rule">
              <code>END</code>
              <span>— close block</span>
            </div>
          </div>
        </div>
      )}

      <div className="editor-wrapper glow-border">
        <div className="line-numbers" aria-hidden="true">
          {Array.from({ length: Math.max(lineCount, 20) }, (_, i) => (
            <div key={i} className="line-num">{i + 1}</div>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          className="editor-textarea"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={`Paste your structured code here...\n\nFILE: src/App.jsx\nCODE:\nexport default function App() {\n  return <h1>Hello</h1>\n}\nEND`}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
        />
      </div>

      {errors.length > 0 && (
        <div className="validation-errors">
          {errors.map((err, i) => (
            <div key={i} className="validation-item validation-error">
              <span className="vi-icon">✕</span>
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="validation-warnings">
          {warnings.map((w, i) => (
            <div key={i} className="validation-item validation-warning">
              <span className="vi-icon">⚠</span>
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      <style>{`
        .editor-panel {
          display: flex;
          flex-direction: column;
          height: 100%;
          overflow: hidden;
        }
        .editor-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 12px;
          border-bottom: 1px solid var(--border);
          background: var(--bg-card);
          flex-shrink: 0;
        }
        .editor-header-left, .editor-header-right {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .panel-label {
          font-size: 9px;
          letter-spacing: 0.1em;
          color: var(--accent-blue);
          background: var(--bg-elevated);
          padding: 2px 6px;
          border-radius: 2px;
        }
        .panel-title {
          font-size: 11px;
          font-weight: 600;
          color: var(--text-secondary);
          letter-spacing: 0.05em;
        }
        .example-hint {
          background: var(--bg-elevated);
          border-bottom: 1px solid var(--border);
          padding: 12px;
          flex-shrink: 0;
        }
        .example-hint-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 8px;
          font-size: 12px;
          font-weight: 600;
        }
        .format-rules {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .format-rule {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 11px;
        }
        .format-rule code {
          background: var(--bg-card);
          border: 1px solid var(--border);
          padding: 2px 8px;
          border-radius: 4px;
          color: var(--accent-cyan);
          font-family: var(--font-mono);
          min-width: 120px;
        }
        .format-rule span { color: var(--text-muted); }
        .editor-wrapper {
          display: flex;
          flex: 1;
          overflow: hidden;
          border-radius: 0;
          border-left: none;
          border-right: none;
          border-bottom: none;
          min-height: 0;
        }
        .line-numbers {
          flex-shrink: 0;
          width: 44px;
          padding: 12px 0;
          background: var(--bg-secondary);
          border-right: 1px solid var(--border);
          overflow: hidden;
          display: flex;
          flex-direction: column;
        }
        .line-num {
          font-size: 11px;
          color: var(--text-muted);
          text-align: right;
          padding: 0 8px;
          line-height: 1.6;
          font-family: var(--font-mono);
          user-select: none;
        }
        .editor-textarea {
          flex: 1;
          resize: none;
          background: var(--bg-primary);
          border: none;
          outline: none;
          color: var(--text-primary);
          font-family: var(--font-mono);
          font-size: 12px;
          line-height: 1.6;
          padding: 12px;
          caret-color: var(--accent-blue);
          tab-size: 2;
          overflow: auto;
        }
        .editor-textarea::placeholder {
          color: var(--text-muted);
          font-style: italic;
        }
        .validation-errors, .validation-warnings {
          flex-shrink: 0;
          padding: 8px 12px;
          display: flex;
          flex-direction: column;
          gap: 4px;
          border-top: 1px solid var(--border);
          max-height: 120px;
          overflow-y: auto;
        }
        .validation-errors { background: #ef444408; }
        .validation-warnings { background: #f59e0b08; }
        .validation-item {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          font-size: 11px;
          line-height: 1.4;
        }
        .validation-error { color: var(--accent-red); }
        .validation-warning { color: var(--accent-amber); }
        .vi-icon { flex-shrink: 0; font-size: 10px; margin-top: 1px; }
      `}</style>
    </div>
  )
}
