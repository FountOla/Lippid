/**
 * Lippid PaymentModal  v2.1
 *
 * FIXED:
 * 1. Amount and currency now come from backend initiate response (not hardcoded)
 * 2. smartMode prop passed through — features list accurate
 * 3. onclose is step-aware — no longer resets when verification is in progress
 * 4. Re-verify button shows transactionId for support reference
 * 5. Error state clearly distinguishes network errors from payment failures
 *
 * Flow:
 *  1. POST /payment/initiate → get tx_ref + real amount/currency from backend
 *  2. Open Flutterwave with that config
 *  3. callback(response) → POST /payment/verify (backend re-verifies with FLW API)
 *  4. verified:true → onSuccess(transactionId)
 */

import React, { useState, useEffect, useRef } from 'react'

const API_BASE = import.meta.env.VITE_API_URL || '/api'

export default function PaymentModal({
  isOpen,
  onClose,
  onSuccess,
  projectName,
  filesCount,
  smartMode = false,
}) {
  const [step,           setStep]           = useState('confirm')
  // confirm | initiating | paying | verifying | success | error
  const [error,          setError]          = useState('')
  const [retryable,      setRetryable]      = useState(false)
  const [txRef,          setTxRef]          = useState(null)
  const [transactionId,  setTransactionId]  = useState(null)
  const [paymentConfig,  setPaymentConfig]  = useState(null)
  const [verifyAttempts, setVerifyAttempts] = useState(0)

  // Track whether we are in an "active" payment flow (FLW overlay open)
  const paymentActiveRef = useRef(false)

  useEffect(() => {
    if (isOpen) {
      setStep('confirm')
      setError('')
      setRetryable(false)
      setTxRef(null)
      setTransactionId(null)
      setPaymentConfig(null)
      setVerifyAttempts(0)
      paymentActiveRef.current = false
    }
  }, [isOpen])

  // ── Step 1: Initiate on backend (issues tx_ref + returns real amount) ───────
  const initiatePayment = async () => {
    setStep('initiating')
    setError('')

    try {
      const res  = await fetch(`${API_BASE}/payment/initiate`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ projectName, filesCount }),
      })
      const data = await res.json()

      if (!res.ok || !data.txRef) {
        throw new Error(data.error || 'Failed to initiate payment session')
      }

      setTxRef(data.txRef)
      setPaymentConfig(data)         // has real amount + currency from backend
      openFlutterwaveCheckout(data)

    } catch (err) {
      setStep('error')
      setError(err.message || 'Could not connect to payment server. Check your internet connection.')
      setRetryable(true)
    }
  }

  // ── Step 2: Open Flutterwave checkout ────────────────────────────────────────
  const loadFlutterwaveScript = () =>
    new Promise((resolve, reject) => {
      if (window.FlutterwaveCheckout) return resolve()
      const existing = document.querySelector('script[src*="flutterwave"]')
      if (existing) {
        existing.addEventListener('load', resolve)
        existing.addEventListener('error', () => reject(new Error('Flutterwave script failed to load')))
        return
      }
      const s = document.createElement('script')
      s.src = 'https://checkout.flutterwave.com/v3.js'
      s.onload = resolve
      s.onerror = () => reject(new Error('Could not load Flutterwave checkout. Check your internet connection.'))
      document.head.appendChild(s)
    })

  const openFlutterwaveCheckout = async (config) => {
    setStep('paying')
    try {
      await loadFlutterwaveScript()
      paymentActiveRef.current = true

      window.FlutterwaveCheckout({
        public_key:      config.publicKey,
        tx_ref:          config.txRef,
        amount:          config.amount,           // ← from backend, not hardcoded
        currency:        config.currency,         // ← from backend, not hardcoded
        payment_options: 'card,mobilemoney,ussd,banktransfer',
        customer: {
          email: 'user@lippid.app',
          name:  'Lippid User',
        },
        customizations: {
          title:       config.title || 'Lippid Smart Builder',
          description: config.description || `Download ${projectName}.zip`,
          logo:        `${window.location.origin}/favicon.svg`,
        },

        // Backend verification — never trust this response.status alone
        callback: (response) => {
          paymentActiveRef.current = false
          const tid = response.transaction_id
          setTransactionId(tid)
          setStep('verifying')
          verifyWithBackend(config.txRef, tid, 0)
        },

        onclose: () => {
          paymentActiveRef.current = false
          // Only revert to confirm if user closed before payment completed
          // and we haven't moved to verifying/success/error yet
          setStep(prev => {
            if (prev === 'paying') return 'confirm'
            return prev  // verifying/success/error — don't reset
          })
        },
      })
    } catch (err) {
      setStep('error')
      setError(err.message || 'Failed to open payment gateway.')
      setRetryable(true)
    }
  }

  // ── Step 3: Backend verification ─────────────────────────────────────────────
  const verifyWithBackend = async (ref, tid, attempt) => {
    setVerifyAttempts(attempt + 1)

    try {
      const res  = await fetch(`${API_BASE}/payment/verify`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ transactionId: tid, txRef: ref }),
      })
      const data = await res.json()

      if (data.verified === true) {
        setStep('success')
        setTimeout(() => onSuccess(tid), 1400)
        return
      }

      // Retryable (gateway timeout, network blip)
      if (data.retryable && attempt < 2) {
        setTimeout(() => verifyWithBackend(ref, tid, attempt + 1), 3000)
        return
      }

      // Already consumed — clear guidance
      if (data.code === 'TOKEN_ALREADY_CONSUMED') {
        setStep('error')
        setError('This transaction was already used to download a file. If you didn\'t receive your file, contact support with your Transaction ID.')
        setRetryable(false)
        return
      }

      setStep('error')
      setError(data.error || 'Payment could not be verified. Please contact support.')
      setRetryable(false)

    } catch (err) {
      if (attempt < 2) {
        setTimeout(() => verifyWithBackend(ref, tid, attempt + 1), 2000 * (attempt + 1))
      } else {
        setStep('error')
        setError('Network error during verification. Click "Re-verify" to try again, or contact support with your Transaction ID.')
        setRetryable(true)
      }
    }
  }

  const handleReVerify = () => {
    if (txRef && transactionId) {
      setStep('verifying')
      setError('')
      verifyWithBackend(txRef, transactionId, 0)
    } else {
      setStep('confirm')
      setError('')
    }
  }

  const canClose = !['initiating', 'paying', 'verifying', 'success'].includes(step)

  if (!isOpen) return null

  return (
    <div
      className="modal-overlay"
      onClick={e => e.target === e.currentTarget && canClose && onClose()}
    >
      <div className="modal-box fade-in">
        <div className="modal-header">
          <div className="modal-title-row">
            <span className="modal-icon">
              {step === 'success' ? '✓' : step === 'error' ? '⚠' : '💳'}
            </span>
            <span className="modal-title">
              {step === 'confirm'    && 'Complete Payment'}
              {step === 'initiating' && 'Starting Payment…'}
              {step === 'paying'     && 'Flutterwave Checkout'}
              {step === 'verifying'  && 'Verifying Payment…'}
              {step === 'success'    && 'Download Unlocked'}
              {step === 'error'      && 'Payment Issue'}
            </span>
          </div>
          {canClose && (
            <button className="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
          )}
        </div>

        <div className="modal-body">
          {step === 'confirm' && (
            <ConfirmStep
              projectName={projectName}
              filesCount={filesCount}
              // Use real amount/currency from backend if already fetched,
              // otherwise show defaults while loading
              amount={paymentConfig?.amount ?? 500}
              currency={paymentConfig?.currency ?? 'NGN'}
              smartMode={smartMode}
              onPay={initiatePayment}
              onCancel={onClose}
            />
          )}
          {(step === 'initiating' || step === 'paying') && (
            <StatusStep
              title={step === 'initiating' ? 'Setting up payment…' : 'Waiting for Flutterwave…'}
              subtitle="Do not close this window"
              spinning
            />
          )}
          {step === 'verifying' && (
            <VerifyingStep attempts={verifyAttempts} />
          )}
          {step === 'success' && (
            <SuccessStep projectName={projectName} />
          )}
          {step === 'error' && (
            <ErrorStep
              message={error}
              retryable={retryable}
              hasTransactionId={!!transactionId}
              transactionId={transactionId}
              onReVerify={handleReVerify}
              onRestart={() => { setStep('confirm'); setError(''); setTxRef(null) }}
              onClose={onClose}
            />
          )}
        </div>
      </div>

      <style>{`
        .modal-overlay {
          position: fixed; inset: 0;
          background: rgba(0,0,0,0.78);
          backdrop-filter: blur(6px);
          display: flex; align-items: center; justify-content: center;
          z-index: 1000; padding: 1rem;
        }
        .modal-box {
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: var(--radius-lg);
          width: 100%; max-width: 440px;
          box-shadow: 0 25px 60px rgba(0,0,0,0.6), var(--glow-blue);
          overflow: hidden;
        }
        .modal-header {
          display: flex; align-items: center; justify-content: space-between;
          padding: 16px 20px; border-bottom: 1px solid var(--border);
          background: var(--bg-elevated);
        }
        .modal-title-row { display: flex; align-items: center; gap: 8px; }
        .modal-icon { font-size: 16px; }
        .modal-title { font-size: 14px; font-weight: 600; color: var(--text-primary); }
        .modal-body { padding: 20px; }
      `}</style>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ConfirmStep({ projectName, filesCount, amount, currency, smartMode, onPay, onCancel }) {
  const features = [
    'Instant ZIP download after verified payment',
    'Payment verified server-side via Flutterwave API',
    smartMode && 'Smart Mode optimizations included',
    'Full project folder structure preserved',
  ].filter(Boolean)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12,
        background: 'var(--bg-elevated)', border: '1px solid var(--border)',
        borderRadius: 'var(--radius-md)', padding: '12px 14px',
      }}>
        <span style={{ fontSize: 22 }}>📦</span>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
            {projectName}.zip
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            {filesCount} file{filesCount !== 1 ? 's' : ''} · Backend-verified payment
          </div>
        </div>
      </div>

      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)',
        padding: '12px 0',
      }}>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total</span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{currency}</span>
          <span style={{ fontSize: 26, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
            {amount.toLocaleString()}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {features.map((f, i) => (
          <div key={i} style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            <span style={{ color: 'var(--accent-green)' }}>✓ </span>{f}
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" style={{ flex: 1 }} onClick={onPay}>
          Pay {currency} {amount.toLocaleString()} →
        </button>
      </div>
    </div>
  )
}

function StatusStep({ title, subtitle, spinning }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      gap: 14, padding: '2rem 0', textAlign: 'center',
    }}>
      {spinning && <div className="pay-spinner" />}
      <div style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 500 }}>{title}</div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{subtitle}</div>
      <style>{`
        .pay-spinner {
          width: 36px; height: 36px;
          border: 3px solid #1f2937;
          border-top-color: var(--accent-blue);
          border-radius: 50%;
          animation: paySpinAnim 0.8s linear infinite;
        }
        @keyframes paySpinAnim { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}

function VerifyingStep({ attempts }) {
  const messages = ['Verifying payment…', 'Contacting Flutterwave API…', 'Confirming transaction…']
  const msg = messages[Math.min(attempts - 1, messages.length - 1)] || 'Verifying…'
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      gap: 14, padding: '2rem 0', textAlign: 'center',
    }}>
      <div className="pay-spinner-cyan" />
      <div style={{ fontSize: 13, color: 'var(--accent-cyan)', fontWeight: 500 }}>{msg}</div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
        {attempts > 1 ? `Attempt ${attempts} of 3…` : 'Checking with Flutterwave servers…'}
      </div>
      <div style={{
        background: '#3b82f610', border: '1px solid #3b82f630', borderRadius: 8,
        padding: '8px 14px', fontSize: 11, color: 'var(--text-muted)', maxWidth: 280,
      }}>
        Do not close this window. Your download will unlock automatically once confirmed.
      </div>
      <style>{`
        .pay-spinner-cyan {
          width: 36px; height: 36px;
          border: 3px solid #1f2937;
          border-top-color: var(--accent-cyan);
          border-radius: 50%;
          animation: paySpinAnim 0.8s linear infinite;
        }
        @keyframes paySpinAnim { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}

function SuccessStep({ projectName }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      gap: 12, padding: '2rem 0', textAlign: 'center',
    }}>
      <div style={{
        width: 60, height: 60, borderRadius: '50%',
        background: '#10b98118', border: '1px solid #10b98150',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 26, color: 'var(--accent-green)',
      }}>✓</div>
      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--accent-green)' }}>
        Download Unlocked ✔
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
        Payment verified by Flutterwave
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
        Preparing {projectName}.zip…
      </div>
    </div>
  )
}

function ErrorStep({ message, retryable, hasTransactionId, transactionId, onReVerify, onRestart, onClose }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{
        background: '#ef444410', border: '1px solid #ef444430',
        borderRadius: 8, padding: 12, fontSize: 12,
        color: 'var(--accent-red)', lineHeight: 1.6,
      }}>
        ⚠ {message}
      </div>

      {hasTransactionId && (
        <div style={{
          background: 'var(--bg-elevated)', border: '1px solid var(--border)',
          borderRadius: 6, padding: '8px 10px',
        }}>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 2 }}>
            Transaction ID (save this for support):
          </div>
          <span style={{ fontSize: 11, color: 'var(--accent-cyan)', fontFamily: 'monospace', wordBreak: 'break-all' }}>
            {transactionId}
          </span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={onClose} style={{ flex: 1 }}>Close</button>
        {retryable && hasTransactionId && (
          <button className="btn btn-primary" onClick={onReVerify} style={{ flex: 2 }}>
            Re-verify Payment →
          </button>
        )}
        {(!retryable || !hasTransactionId) && (
          <button className="btn btn-primary" onClick={onRestart} style={{ flex: 2 }}>
            Try Again →
          </button>
        )}
      </div>
    </div>
  )
}
