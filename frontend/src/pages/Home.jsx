/**
 * Lippid Home — Hybrid Preview Workspace
 *
 * Preview modes:
 *  instant → CodePen-style, no install, returns HTML blob
 *  build   → npm install + vite build + serve static
 *  dev     → npm install + npm run dev
 *
 * Flow: parse → smartMode → detectPreviewMode → preview → payment → build ZIP
 */

import React, { useState, useEffect, useRef, useCallback } from 'react'

import Editor       from '../components/Editor.jsx'
import PreviewPanel from '../components/PreviewPanel.jsx'
import FileTree     from '../components/FileTree.jsx'
import ProjectName  from '../components/ProjectName.jsx'
import SmartToggle  from '../components/SmartToggle.jsx'
import BuildButton  from '../components/BuildButton.jsx'
import PaymentModal from '../components/PaymentModal.jsx'
import TopBar       from '../components/TopBar.jsx'

import { parseInput }         from '../utils/parser.js'
import { detectProjectName }  from '../utils/detectName.js'
import { detectProjectType }  from '../utils/api.js'
import { generatePreview }    from '../utils/previewClient.js'
import { runSmartModeClient } from '../utils/smartMode.js'
import { sanitizeProjectName } from '../utils/sanitize.js'

const API_BASE = import.meta.env.VITE_API_URL || '/api'
const POLL_MS  = 1500

export default function Home() {
  // ── Input / parse state ────────────────────────────────────────────────────
  const [rawInput,         setRawInput]         = useState('')
  const [files,            setFiles]            = useState([])
  const [errors,           setErrors]           = useState([])
  const [warnings,         setWarnings]         = useState([])
  const [projectName,      setProjectName]      = useState('lippid-project')
  const [nameAutoDetected, setNameAutoDetected] = useState(false)
  const [projectType,      setProjectType]      = useState('unknown')

  // ── Smart mode ─────────────────────────────────────────────────────────────
  const [smartMode,    setSmartMode]    = useState(true)
  const [smartRunning, setSmartRunning] = useState(false)

  // ── Preview state ──────────────────────────────────────────────────────────
  const [previewMode,    setPreviewMode]    = useState(null)   // 'instant'|'build'|'dev'
  const [previewStatus,  setPreviewStatus]  = useState('idle') // 'idle'|'loading'|'ready'|'error'
  const [previewData,    setPreviewData]    = useState(null)   // { content } for instant
  const [previewUrl,     setPreviewUrl]     = useState(null)   // for build/dev
  const [previewStep,    setPreviewStep]    = useState('idle')
  const [previewLogs,    setPreviewLogs]    = useState([])
  const [previewError,   setPreviewError]   = useState(null)
  const [sessionId,      setSessionId]      = useState(null)

  // ── Build / payment state ──────────────────────────────────────────────────
  const [buildStep,    setBuildStep]    = useState('idle')
  const [showPayment,  setShowPayment]  = useState(false)
  const [transactionId,setTransactionId]= useState(null)
  const [selectedFile, setSelectedFile] = useState(null)
  const [downloadError,setDownloadError]= useState(null)  // error from failed ZIP download

  const processedFilesRef  = useRef([])
  const parseDebounceRef   = useRef(null)
  const pollTimerRef       = useRef(null)
  const activeSessionRef   = useRef(null)

  // ── Live parse ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!rawInput.trim()) {
      setFiles([]); setErrors([]); setWarnings([])
      setPreviewData(null); setPreviewUrl(null)
      setPreviewStatus('idle'); setPreviewMode(null)
      setBuildStep('idle'); processedFilesRef.current = []; setDownloadError(null)
      return
    }

    clearTimeout(parseDebounceRef.current)
    parseDebounceRef.current = setTimeout(() => {
      const result = parseInput(rawInput)
      setFiles(result.files)
      setErrors(result.errors)
      setWarnings(result.warnings)
      processedFilesRef.current = result.files

      if (result.files.length > 0) {
        const type = detectProjectType(result.files)
        setProjectType(type)
        const name = detectProjectName(result.files)
        if (name !== 'lippid-project') { setProjectName(name); setNameAutoDetected(true) }
      }
    }, 400)
  }, [rawInput])

  // ── Cleanup sessions on unmount ─────────────────────────────────────────────
  useEffect(() => {
    return () => {
      clearInterval(pollTimerRef.current)
      if (activeSessionRef.current) {
        fetch(`${API_BASE}/preview/${activeSessionRef.current}`, { method: 'DELETE' }).catch(() => {})
      }
    }
  }, [])

  // ── Poll for build/dev status ──────────────────────────────────────────────
  const startPolling = useCallback((sid) => {
    clearInterval(pollTimerRef.current)
    pollTimerRef.current = setInterval(async () => {
      try {
        const res  = await fetch(`${API_BASE}/preview/status/${sid}`)
        const data = await res.json()

        if (data.logs?.length) setPreviewLogs(data.logs)

        if (data.status === 'ready') {
          clearInterval(pollTimerRef.current)
          setPreviewUrl(API_BASE + data.previewPath)
          setPreviewStatus('ready')
          setPreviewStep('ready')
        } else if (data.status === 'error') {
          clearInterval(pollTimerRef.current)
          setPreviewStatus('error')
          setPreviewError(data.error)
          setPreviewStep('error')
        }
        // else still running — keep polling
      } catch {
        // network blip — keep polling
      }
    }, POLL_MS)
  }, [])

  // ── Build handler ──────────────────────────────────────────────────────────
  const handleBuild = async () => {
    if (buildStep === 'ready') { setShowPayment(true); return }
    if (errors.length > 0 || files.length === 0) return

    try {
      setBuildStep('parsing')
      await sleep(300)

      let current = [...files]

      if (smartMode) {
        setBuildStep('smart')
        setSmartRunning(true)
        const sr = runSmartModeClient(current, projectType)
        current = sr.files
        setFiles(current)
        if (sr.warnings.length) setWarnings(p => [...p, ...sr.warnings])
        await sleep(500)
        setSmartRunning(false)
      }

      processedFilesRef.current = current

      // ── Trigger preview ──────────────────────────────────────────────────
      setBuildStep('preview')
      setPreviewStatus('loading')
      setPreviewStep('analyzing')
      setPreviewLogs([])
      setPreviewError(null)
      setPreviewUrl(null)
      setPreviewData(null)

      // Destroy old session if any
      if (activeSessionRef.current) {
        fetch(`${API_BASE}/preview/${activeSessionRef.current}`, { method: 'DELETE' }).catch(() => {})
        activeSessionRef.current = null
      }

      // Call /preview to start the preview
      const res  = await fetch(`${API_BASE}/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: current, projectType }),
      })
      const data = await res.json()

      if (!res.ok) throw new Error(data.error || 'Preview failed')

      setPreviewMode(data.mode)

      if (data.mode === 'instant') {
        // Instant — HTML blob returned directly
        setPreviewData({ content: data.previewHtml, simplified: data.simplified, fallback: data.fallback })
        setPreviewStatus('ready')
        setPreviewStep('ready')
      } else {
        // Build/dev — async, poll for status
        setSessionId(data.sessionId)
        activeSessionRef.current = data.sessionId
        setPreviewStep('creating')
        startPolling(data.sessionId)
      }

      setBuildStep('ready')

    } catch (err) {
      console.error('[Build]', err)
      setBuildStep('error')
      setPreviewStatus('error')
      setPreviewError(err.message)
      setPreviewStep('error')
      setSmartRunning(false)
    }
  }

  // ── Payment success → download ZIP ─────────────────────────────────────────
  const handlePaymentSuccess = async (tid) => {
    setTransactionId(tid)
    setShowPayment(false)
    setDownloadError(null)
    setBuildStep('building')
    await downloadFromBackend(tid)
  }

  const downloadFromBackend = async (tid) => {
    const safeName = sanitizeProjectName(projectName)
    try {
      const res = await fetch(`${API_BASE}/build`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: processedFilesRef.current,
          projectName: safeName,
          smartMode, projectType,
          transaction_id: tid,
        }),
      })
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        const err = new Error(e.error || `Build failed (HTTP ${res.status})`)
        err.status = res.status
        err.paymentRequired = res.status === 402
        throw err
      }
      const blob = await res.blob()
      const url  = URL.createObjectURL(blob)
      const a    = document.createElement('a')
      a.href = url; a.download = `${safeName}.zip`
      document.body.appendChild(a); a.click(); a.remove()
      URL.revokeObjectURL(url)
      setBuildStep('done')
      setTimeout(() => setBuildStep('idle'), 4000)
    } catch (err) {
      console.error('[Download]', err)
      // If token is still valid, user can retry download without re-paying
      // Show error with retry option in BuildButton
      setBuildStep('error')
      // Store download error for retry UI
      setDownloadError(err.message)
    }
  }

  const handleRetryDownload = () => {
    if (transactionId) {
      setDownloadError(null)
      setBuildStep('building')
      downloadFromBackend(transactionId)
    }
  }

  const handleClearInput = () => {
    setRawInput(''); setFiles([]); setErrors([]); setWarnings([])
    setPreviewData(null); setPreviewUrl(null); setPreviewStatus('idle')
    setPreviewMode(null); setPreviewStep('idle'); setPreviewLogs([])
    setProjectType('unknown'); setProjectName('lippid-project'); setNameAutoDetected(false)
    setBuildStep('idle'); setTransactionId(null); setDownloadError(null); processedFilesRef.current = []
    clearInterval(pollTimerRef.current)
    if (activeSessionRef.current) {
      fetch(`${API_BASE}/preview/${activeSessionRef.current}`, { method: 'DELETE' }).catch(() => {})
      activeSessionRef.current = null
    }
  }

  const canBuild = files.length > 0 && errors.length === 0

  return (
    <div className="home">
      <TopBar
        filesCount={files.length}
        projectType={projectType}
      />

      <div className="workspace">
        {/* Left: Editor */}
        <div className="workspace-left">
          <Editor
            value={rawInput}
            onChange={setRawInput}
            errors={errors}
            warnings={warnings}
            onClear={handleClearInput}
          />
        </div>

        {/* Center: Sidebar */}
        <div className="workspace-sidebar">
          <div className="sidebar-inner">
            {files.length > 0 && (
              <>
                <ProjectName value={projectName} onChange={setProjectName} autoDetected={nameAutoDetected} />
                <FileTree files={files} selectedFile={selectedFile} onSelectFile={setSelectedFile} />
              </>
            )}

            <SmartToggle enabled={smartMode} onChange={setSmartMode} isRunning={smartRunning} />

            <BuildButton
              onClick={handleBuild}
              step={buildStep}
              disabled={!canBuild}
              hasInput={rawInput.trim().length > 0}
              hasErrors={errors.length > 0}
              filesCount={files.length}
              downloadError={downloadError}
              onRetryDownload={transactionId ? handleRetryDownload : null}
            />

            {(buildStep === 'done' || buildStep === 'idle') && transactionId && (
              <div className="tx-receipt">
                <span className="tx-label">TX</span>
                <span className="tx-id">{transactionId}</span>
              </div>
            )}

            {files.length > 0 && (
              <div className="file-stats">
                <StatItem label="Files" value={files.length} />
                <StatItem label="Type"  value={
                  <span className={`badge badge-${getTypeColor(projectType)}`} style={{ fontSize: 9 }}>{projectType}</span>
                } />
                <StatItem label="Size"  value={fmtBytes(files.reduce((s, f) => s + (f.size||0), 0))} />
              </div>
            )}
          </div>
        </div>

        {/* Right: Preview */}
        <div className="workspace-right">
          <PreviewPanel
            files={files}
            previewData={previewData}
            previewMode={previewMode}
            previewStatus={previewStatus}
            previewUrl={previewUrl}
            previewStep={previewStep}
            previewLogs={previewLogs}
            previewError={previewError}
            projectType={projectType}
            selectedFile={selectedFile}
            onSelectFile={setSelectedFile}
            isLoading={previewStatus === 'loading' && previewStep === 'analyzing'}
          />
        </div>
      </div>

      <PaymentModal
        isOpen={showPayment}
        onClose={() => { setShowPayment(false); setBuildStep('ready') }}
        onSuccess={handlePaymentSuccess}
        projectName={projectName}
        filesCount={files.length}
        smartMode={smartMode}
      />

      <style>{`
        .home { display:flex; flex-direction:column; height:100vh; overflow:hidden; }
        .workspace { display:grid; grid-template-columns:1fr 240px 1fr; flex:1; min-height:0; }
        .workspace-left, .workspace-right { display:flex; flex-direction:column; min-height:0; border-right:1px solid var(--border); }
        .workspace-right { border-right:none; border-left:1px solid var(--border); }
        .workspace-sidebar { display:flex; flex-direction:column; border-right:1px solid var(--border); background:var(--bg-secondary); overflow-y:auto; }
        .sidebar-inner { display:flex; flex-direction:column; gap:10px; padding:12px; flex:1; }
        .tx-receipt { display:flex; align-items:center; gap:6px; padding:6px 8px; background:var(--bg-card); border:1px solid var(--border); border-radius:var(--radius-sm); overflow:hidden; }
        .tx-label { font-size:9px; color:var(--accent-green); background:#10b98115; padding:1px 5px; border-radius:2px; flex-shrink:0; }
        .tx-id { font-size:9px; color:var(--text-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .file-stats { display:flex; gap:8px; padding:8px; background:var(--bg-card); border:1px solid var(--border); border-radius:var(--radius-md); }
        @media(max-width:900px){
          .workspace { grid-template-columns:1fr; overflow-y:auto; }
          .workspace-left { height:50vh; border-right:none; border-bottom:1px solid var(--border); }
          .workspace-sidebar { border-right:none; border-bottom:1px solid var(--border); }
          .workspace-right { height:50vh; border-left:none; }
        }
      `}</style>
    </div>
  )
}

function StatItem({ label, value }) {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:3, flex:1, alignItems:'center' }}>
      <span style={{ fontSize:9, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.08em' }}>{label}</span>
      <span style={{ fontSize:12, fontWeight:600, color:'var(--text-primary)' }}>{value}</span>
    </div>
  )
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

function fmtBytes(b) {
  if (b < 1024) return `${b}B`
  if (b < 1024*1024) return `${(b/1024).toFixed(1)}KB`
  return `${(b/1024/1024).toFixed(2)}MB`
}

function getTypeColor(t) {
  return { react:'cyan', node:'green', html:'amber', python:'amber', unknown:'blue' }[t] || 'blue'
}
