/**
 * Static / Fallback Preview
 * For Node.js, Python, and unknown project types
 */

export function generateStaticPreview(files, projectType) {
  const entryFile = findEntry(files, projectType)
  const colors = { node: '#10b981', python: '#f59e0b', unknown: '#3b82f6' }
  const icons = { node: '⬡', python: '🐍', unknown: '📦' }
  const color = colors[projectType] || '#3b82f6'
  const icon = icons[projectType] || '📦'

  const cmds = {
    node: `npm install && node ${entryFile?.path || 'index.js'}`,
    python: `pip install -r requirements.txt && python ${entryFile?.path || 'main.py'}`,
    unknown: 'Follow project README',
  }

  const fileRows = files.map(f => `
    <div class="fr">
      <span class="fdot" style="background:${getLangColor(f.extension)}"></span>
      <span class="fp">${esc(f.path)}</span>
      <span class="fs">${fmtB(f.size||0)}</span>
    </div>`).join('')

  const entryPreview = entryFile
    ? `<div class="section">
        <div class="st">Entry: ${esc(entryFile.path)}</div>
        <pre class="code">${esc(entryFile.content.slice(0,600))}${entryFile.content.length>600?'\n...':''}</pre>
       </div>`
    : ''

  return {
    type: 'iframe',
    content: `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'JetBrains Mono',monospace;background:#0a0a0a;color:#e2e8f0;padding:1.5rem;font-size:13px}
    .hdr{display:flex;align-items:center;gap:10px;margin-bottom:1.5rem;padding-bottom:1rem;border-bottom:1px solid #1f2937}
    .badge{background:${color}15;color:${color};border:1px solid ${color}30;padding:2px 10px;border-radius:100px;font-size:10px}
    .notice{background:${color}10;border:1px solid ${color}30;border-radius:8px;padding:12px;margin-bottom:1.5rem;font-size:12px;color:${color};line-height:1.6}
    .notice code{background:#1f2937;padding:2px 6px;border-radius:3px;font-size:11px}
    .section{margin-bottom:1.5rem}
    .st{color:#4a5568;font-size:10px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:8px}
    .code{background:#0f0f0f;border:1px solid #1f2937;border-radius:8px;padding:12px;color:#8b99b0;font-size:11px;line-height:1.6;white-space:pre-wrap;overflow-x:auto}
    .fr{display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid #0f0f0f}
    .fdot{width:6px;height:6px;border-radius:50%;flex-shrink:0}
    .fp{flex:1;color:#8b99b0;font-size:11px}
    .fs{color:#374151;font-size:10px}
  </style>
</head>
<body>
  <div class="hdr">
    <span style="font-size:18px">${icon}</span>
    <strong style="font-size:14px">${projectType.charAt(0).toUpperCase()+projectType.slice(1)} Project</strong>
    <span class="badge">${projectType.toUpperCase()}</span>
  </div>
  <div class="notice">
    Browser preview not available for ${projectType} projects.<br>
    After download: <code>${esc(cmds[projectType] || 'see README')}</code>
  </div>
  ${entryPreview}
  <div class="section">
    <div class="st">Files (${files.length})</div>
    ${fileRows}
  </div>
</body>
</html>`,
  }
}

function findEntry(files, type) {
  const candidates = {
    node: ['index.js', 'server.js', 'app.js', 'index.ts'],
    python: ['main.py', 'app.py', 'run.py'],
    unknown: [],
  }
  const list = candidates[type] || []
  return files.find(f => list.includes(f.path)) || files[0]
}

function getLangColor(ext) {
  const m = {jsx:'#22d3ee',tsx:'#3b82f6',js:'#f59e0b',ts:'#3b82f6',py:'#f59e0b',
    css:'#8b5cf6',html:'#ef4444',json:'#10b981',md:'#6b7280',sh:'#10b981'}
  return m[ext] || '#4a5568'
}
function fmtB(b) { return b<1024?`${b}B`:`${(b/1024).toFixed(1)}KB` }
function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') }
