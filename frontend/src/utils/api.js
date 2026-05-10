/**
 * Lippid API Client
 *
 * Payment flow (v1.1 — fixed):
 *   initiatePayment()  → POST /payment/initiate  (backend issues tx_ref)
 *   verifyPayment()    → POST /payment/verify    (backend calls FLW API)
 *   buildZip()         → POST /build             (requires verified transaction_id)
 */

const BASE_URL = import.meta.env.VITE_API_URL || '/api'

async function request(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  })
  const data = await res.json().catch(() => ({ error: 'Invalid server response' }))
  if (!res.ok) throw new Error(data.error || data.message || `HTTP ${res.status}`)
  return data
}

/**
 * Parse FILE/CODE/END input on backend
 */
export async function parseCode(rawInput) {
  return request('/parse', {
    method: 'POST',
    body: JSON.stringify({ input: rawInput }),
  })
}

/**
 * Detect project type from file list (client-side — no network call needed)
 */
export function detectProjectType(files) {
  if (!files || files.length === 0) return 'unknown'

  const paths = files.map(f => f.path.toLowerCase())
  const exts  = paths.map(p => p.split('.').pop())
  const allContent = files.map(f => f.content || '').join('\n')

  // React: JSX/TSX or React in package.json dependencies
  const pkgFile = files.find(f => f.path === 'package.json')
  if (pkgFile) {
    try {
      const pkg = JSON.parse(pkgFile.content)
      const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies }
      if (deps.react || deps['react-dom'] || deps.next) return 'react'
    } catch {}
  }
  if (exts.some(e => e === 'jsx' || e === 'tsx')) return 'react'
  if (allContent.includes("from 'react'") || allContent.includes('from "react"')) return 'react'

  // Python
  if (exts.some(e => e === 'py') && !exts.some(e => e === 'js' || e === 'ts')) return 'python'

  // HTML
  if (paths.some(p => p.endsWith('.html'))) return 'html'

  // Node.js
  const nodeEntries = ['index.js', 'server.js', 'app.js', 'index.ts', 'server.ts', 'main.js']
  if (nodeEntries.some(e => paths.includes(e)) || pkgFile) return 'node'
  if (exts.some(e => e === 'js' || e === 'ts')) return 'node'

  return 'unknown'
}

// ── Payment API (v1.1) ────────────────────────────────────────────────────────

/**
 * Step 1: Initiate payment — backend creates a signed tx_ref
 * Returns: { txRef, amount, currency, publicKey, title, description }
 */
export async function initiatePayment(projectName, filesCount) {
  return request('/payment/initiate', {
    method: 'POST',
    body: JSON.stringify({ projectName, filesCount }),
  })
}

/**
 * Step 2: Verify payment — backend calls Flutterwave API independently
 * Returns: { verified: boolean, transactionId, message, ... }
 * Only verified:true means the download should be unlocked.
 */
export async function verifyPayment(transactionId, txRef) {
  return request('/payment/verify', {
    method: 'POST',
    body: JSON.stringify({ transactionId, txRef }),
  })
}

/**
 * Poll payment status (used if user re-opens app mid-session)
 */
export async function getPaymentStatus(txRef) {
  return request(`/payment/status/${txRef}`)
}

/**
 * Download ZIP from backend (requires verified transaction_id)
 * Returns a Blob, not JSON — caller handles binary streaming.
 */
export async function downloadZip({ files, projectName, smartMode, projectType, transactionId }) {
  const res = await fetch(`${BASE_URL}/build`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      files,
      projectName,
      smartMode,
      projectType,
      transaction_id: transactionId,
    }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw Object.assign(new Error(err.error || `Build failed (HTTP ${res.status})`), {
      status: res.status,
      paymentRequired: res.status === 402,
    })
  }

  return res.blob()
}

/**
 * Get live stats from backend
 */
export async function fetchStats() {
  return request('/stats')
}

// ── Hybrid Preview API (v2.0) ─────────────────────────────────────────────────

/**
 * Request a preview — returns instantly for 'instant' mode,
 * or returns a sessionId + pollUrl for 'build'/'dev' modes.
 */
export async function requestPreview(files, projectType) {
  return request('/preview', {
    method: 'POST',
    body: JSON.stringify({ files, projectType }),
  })
}

/**
 * Poll preview session status (build/dev modes)
 * @returns {{ status: 'running'|'ready'|'error', url?, error?, logs? }}
 */
export async function pollPreviewStatus(sessionId) {
  const res = await fetch(`${BASE_URL}/preview/status/${sessionId}`)
  return res.json()
}

/**
 * Destroy a preview session (frees port + temp dir)
 */
export async function destroyPreviewSession(sessionId) {
  return fetch(`${BASE_URL}/preview/${sessionId}`, { method: 'DELETE' })
}
