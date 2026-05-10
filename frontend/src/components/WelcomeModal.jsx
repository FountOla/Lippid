/**
 * Lippid WelcomeModal
 *
 * Shown automatically on every visit (no localStorage suppression — shows every time).
 * Uses Iconify web components loaded via CDN in index.html.
 * Icon set: Phosphor (ph:) — clean, consistent line icons.
 *
 * Pricing: $19.99 per ZIP export (USD)
 * Backend env: PAYMENT_AMOUNT=1999 PAYMENT_CURRENCY=USD (cents → dollars display)
 */

import React, { useState, useEffect } from 'react'

// Helper: render an Iconify icon using the web component
// <iconify-icon> is registered by the CDN script in index.html
function Icon({ name, size = 20, color, style: extraStyle }) {
  return (
    <iconify-icon
      icon={name}
      width={size}
      height={size}
      style={{
        color: color || 'currentColor',
        display: 'inline-flex',
        verticalAlign: 'middle',
        flexShrink: 0,
        ...extraStyle,
      }}
    />
  )
}

// ── Content sections ──────────────────────────────────────────────────────────

const SECTIONS = [
  {
    icon:  'ph:code-bold',
    color: '#22d3ee',
    title: 'How it works',
    items: [
      'Free access to the platform — available 24/7, all year round',
      'Build unlimited projects anytime',
      'Live code editing in-browser',
      'Instant structured code generation',
      'Full project preview before export',
    ],
    itemIcon: 'ph:check-circle-bold',
    itemColor: '#22d3ee',
  },
  {
    icon:  'ph:package-bold',
    color: '#3b82f6',
    title: 'ZIP Export System',
    badge: '$19.99 per export',
    badgeColor: '#3b82f6',
    items: [
      'Clean, organized folder structure',
      'Production-ready code output',
      'Download only what you choose to export',
    ],
    itemIcon: 'ph:check-circle-bold',
    itemColor: '#3b82f6',
  },
  {
    icon:  'ph:rocket-launch-bold',
    color: '#8b5cf6',
    title: 'Build Anything',
    items: [
      'HTML, CSS & JavaScript projects',
      'React & modern web apps',
      'Full websites & application systems',
      'AI-generated structured project code',
    ],
    itemIcon: 'ph:check-circle-bold',
    itemColor: '#8b5cf6',
  },
  {
    icon:  'ph:lock-simple-bold',
    color: '#10b981',
    title: 'Privacy First',
    items: [
      'No signup required',
      'Completely anonymous usage',
      'Only you can access your projects',
      'Secure export system',
    ],
    itemIcon: 'ph:shield-check-bold',
    itemColor: '#10b981',
  },
  {
    icon:  'ph:lightning-bold',
    color: '#f59e0b',
    title: 'No Limits Experience',
    items: [
      'No token restrictions',
      'No ads or interruptions',
      'No subscriptions',
      'Full creative freedom, anytime',
    ],
    itemIcon: 'ph:star-bold',
    itemColor: '#f59e0b',
  },
]

// ── Component ─────────────────────────────────────────────────────────────────

export default function WelcomeModal({ onClose, onStart }) {
  const [visible, setVisible] = useState(false)

  // Fade in on mount
  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 30)
    return () => clearTimeout(t)
  }, [])

  // Escape key closes
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') handleClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const handleClose  = () => { setVisible(false); setTimeout(onClose,  180) }
  const handleStart  = () => { setVisible(false); setTimeout(onStart || onClose, 180) }

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && handleClose()}
      style={{
        position:   'fixed',
        inset:       0,
        zIndex:      900,
        background: 'rgba(0,0,0,0.82)',
        backdropFilter: 'blur(6px)',
        display:    'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding:    '16px',
        opacity:    visible ? 1 : 0,
        transition: 'opacity 0.18s ease',
      }}
    >
      <div style={{
        background:  'var(--bg-card)',
        border:      '1px solid var(--border)',
        borderRadius: 16,
        width:        '100%',
        maxWidth:     640,
        maxHeight:    '92vh',
        overflowY:   'auto',
        boxShadow:   '0 32px 80px rgba(0,0,0,0.7), 0 0 0 1px #3b82f620, 0 0 40px #3b82f608',
        transform:   visible ? 'translateY(0) scale(1)' : 'translateY(12px) scale(0.98)',
        transition:  'transform 0.18s ease, opacity 0.18s ease',
        scrollbarWidth: 'thin',
      }}>

        {/* ── Hero header ── */}
        <div style={{
          padding:    '28px 28px 20px',
          borderBottom: '1px solid var(--border)',
          background:  'linear-gradient(135deg, #0d1117 0%, #111827 100%)',
          borderRadius: '16px 16px 0 0',
          position:   'relative',
        }}>
          {/* Close button */}
          <button
            onClick={handleClose}
            title="Close (Esc)"
            style={{
              position: 'absolute', top: 14, right: 14,
              background: 'var(--bg-elevated)', border: '1px solid var(--border)',
              borderRadius: 6, width: 28, height: 28, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--text-muted)', transition: 'all 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = '#1f2937'; e.currentTarget.style.color = 'var(--text-primary)' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--bg-elevated)'; e.currentTarget.style.color = 'var(--text-muted)' }}
          >
            <Icon name="ph:x-bold" size={14} />
          </button>

          {/* Logo + headline */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <div style={{
              width: 40, height: 40, borderRadius: 10,
              background: 'linear-gradient(135deg, #1d4ed8, #3b82f6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
              boxShadow: '0 0 20px #3b82f640',
            }}>
              <Icon name="ph:hexagon-bold" size={22} color="white" />
            </div>
            <div>
              <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
                Lippid
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Smart Builder
              </div>
            </div>
          </div>

          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.25, marginBottom: 6 }}>
            Instant Code → Project Builder
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 14 }}>
            Build 24/7. Pay only when you export.
          </div>

          {/* Savings badge */}
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: '#10b98115', border: '1px solid #10b98130',
            borderRadius: 100, padding: '5px 12px',
          }}>
            <Icon name="ph:trend-down-bold" size={13} color="#10b981" />
            <span style={{ fontSize: 11, color: '#10b981', fontWeight: 600 }}>
              Save up to $200/month vs AI subscription tools
            </span>
          </div>
        </div>

        {/* ── Section grid ── */}
        <div style={{ padding: '20px 28px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {SECTIONS.map((section, si) => (
            <Section key={si} {...section} />
          ))}
        </div>

        {/* ── No paywalls note ── */}
        <div style={{
          margin: '0 28px',
          background: '#ef444408', border: '1px solid #ef444420',
          borderRadius: 8, padding: '10px 14px',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <Icon name="ph:prohibit-bold" size={15} color="#ef4444" />
          <span style={{ fontSize: 11.5, color: '#ef4444', fontWeight: 600 }}>
            No paywalls to build.&nbsp;
          </span>
          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            Only pay to export your finished project.
          </span>
        </div>

        {/* ── CTA buttons ── */}
        <div style={{
          padding:       '20px 28px 24px',
          display:       'flex',
          gap:           10,
          flexWrap:      'wrap',
        }}>
          <button
            onClick={handleClose}
            style={{
              flex:           '1 1 120px',
              padding:        '11px 18px',
              borderRadius:   8,
              border:         '1px solid var(--border)',
              background:     'var(--bg-elevated)',
              color:          'var(--text-secondary)',
              fontSize:       12,
              fontFamily:     'var(--font-mono)',
              fontWeight:     500,
              cursor:         'pointer',
              display:        'flex',
              alignItems:     'center',
              justifyContent: 'center',
              gap:            6,
              transition:     'all 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = '#1f2937'; e.currentTarget.style.color = 'var(--text-primary)' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--bg-elevated)'; e.currentTarget.style.color = 'var(--text-secondary)' }}
          >
            <Icon name="ph:x-circle-bold" size={14} />
            Close
          </button>

          <button
            onClick={handleStart}
            style={{
              flex:           '2 1 200px',
              padding:        '11px 22px',
              borderRadius:   8,
              border:         '1px solid #3b82f6',
              background:     'linear-gradient(135deg, #1d4ed8, #2563eb)',
              color:          'white',
              fontSize:       12,
              fontFamily:     'var(--font-mono)',
              fontWeight:     700,
              cursor:         'pointer',
              display:        'flex',
              alignItems:     'center',
              justifyContent: 'center',
              gap:            7,
              boxShadow:      '0 0 20px #3b82f640, 0 4px 14px #1d4ed830',
              transition:     'all 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 0 28px #3b82f660, 0 4px 18px #1d4ed850'; e.currentTarget.style.transform = 'translateY(-1px)' }}
            onMouseLeave={e => { e.currentTarget.style.boxShadow = '0 0 20px #3b82f640, 0 4px 14px #1d4ed830'; e.currentTarget.style.transform = 'translateY(0)' }}
          >
            Start Building Now
            <Icon name="ph:arrow-right-bold" size={14} />
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Section component ─────────────────────────────────────────────────────────

function Section({ icon, color, title, badge, badgeColor, items, itemIcon, itemColor }) {
  const [open, setOpen] = useState(true)

  return (
    <div style={{
      borderRadius: 8,
      border:       '1px solid var(--border)',
      overflow:     'hidden',
      background:   'var(--bg-elevated)',
      marginBottom: 4,
    }}>
      {/* Section header — clickable to collapse */}
      <button
        onClick={() => setOpen(v => !v)}
        style={{
          width:          '100%',
          display:        'flex',
          alignItems:     'center',
          gap:            9,
          padding:        '10px 14px',
          background:     'transparent',
          border:         'none',
          cursor:         'pointer',
          textAlign:      'left',
        }}
      >
        <Icon name={icon} size={17} color={color} />
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', flex: 1 }}>
          {title}
        </span>
        {badge && (
          <span style={{
            fontSize: 10, fontWeight: 700,
            background: badgeColor + '18',
            border: `1px solid ${badgeColor}35`,
            color: badgeColor,
            padding: '2px 8px', borderRadius: 100,
          }}>
            {badge}
          </span>
        )}
        <Icon
          name={open ? 'ph:caret-up-bold' : 'ph:caret-down-bold'}
          size={12}
          color="var(--text-muted)"
        />
      </button>

      {/* Items */}
      {open && (
        <div style={{
          borderTop: '1px solid var(--border)',
          padding: '10px 14px 12px',
          display: 'flex', flexDirection: 'column', gap: 6,
        }}>
          {items.map((item, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 7 }}>
              <Icon name={itemIcon} size={13} color={itemColor} style={{ marginTop: 1, flexShrink: 0 }} />
              <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                {item}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
