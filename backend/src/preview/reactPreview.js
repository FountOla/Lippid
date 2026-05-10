/**
 * Lippid React Preview Engine — Backend (v4.0)
 * Mirrors frontend/src/utils/reactPreviewEngine.js
 *
 * Key fixes from v3:
 *  - React APIs destructured at bundle top (no regex substitution)
 *  - eval() removed from mount
 *  - Sandbox "Script error." fixed via correct HTML shell
 */

const REACT_DESTRUCTURE = [
  'useState','useEffect','useCallback','useMemo','useRef','useContext',
  'useReducer','useLayoutEffect','useId','useTransition','useDeferredValue',
  'useImperativeHandle','useInsertionEffect','useSyncExternalStore',
  'createContext','forwardRef','memo','lazy','Suspense','Fragment',
  'StrictMode','cloneElement','createElement','Children','createRef',
  'isValidElement','Component','PureComponent','createPortal',
]

export function generateReactPreview(files) {
  try {
    return { type: 'iframe', simplified: true, content: runPipeline(files) }
  } catch (err) {
    console.warn('[ReactPreview v4]', err.message)
    return { type: 'iframe', simplified: true, fallback: true, content: buildFallback(files, err.message) }
  }
}

// ── Meta ──────────────────────────────────────────────────────────────────────
function getMeta(files) {
  let pkg = {}
  try { const p = files.find(f => f.path === 'package.json'); if (p) pkg = JSON.parse(p.content) } catch {}
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  return {
    name: pkg.name || 'React App', deps,
    hasTailwind: !!deps.tailwindcss, hasReactIcons: !!deps['react-icons'],
    hasLucide: !!deps['lucide-react'], hasFramerMotion: !!deps['framer-motion'],
    hasRecharts: !!deps.recharts, hasDayjs: !!deps.dayjs,
    hasLodash: !!deps.lodash, hasAxios: !!deps.axios,
  }
}

// ── Classify ──────────────────────────────────────────────────────────────────
function classify(files) {
  const jsx = [], css = []
  for (const f of files) {
    if (/node_modules|\.test\.|\.spec\.|\.d\.ts$|vite\.config|webpack\.config|babel\.config|jest\.config|rollup\.config/.test(f.path)) continue
    if (/^(?:src\/)?(?:main|index)\.[jt]sx?$/.test(f.path)) {
      const c = f.content || ''
      if ((c.includes('ReactDOM') || c.includes('createRoot')) && !c.includes('export default') && !c.includes('export const')) continue
    }
    if (/\.(jsx|tsx|js|ts)$/.test(f.path)) jsx.push(f)
    else if (f.path.endsWith('.css')) css.push(f)
  }
  return { jsx, css }
}

// ── Find Root ─────────────────────────────────────────────────────────────────
function findRoot(files) {
  const checks = [
    f => f.path === 'src/App.jsx', f => f.path === 'src/App.tsx', f => f.path === 'src/App.js',
    f => f.path === 'App.jsx', f => f.path === 'App.tsx', f => f.path === 'App.js',
    f => f.path.endsWith('/App.jsx'), f => f.path.endsWith('/App.tsx'),
    f => /\.(jsx|tsx)$/.test(f.path) && /\bapp\b/i.test(f.path.split('/').pop()),
    f => /\.(jsx|tsx)$/.test(f.path),
    f => /\.js$/.test(f.path) && !f.path.endsWith('.config.js'),
  ]
  for (const c of checks) { const h = files.find(c); if (h) return h }
  return files[0] || null
}

// ── Topo Sort ─────────────────────────────────────────────────────────────────
function topoSort(files, root) {
  const out = [], seen = new Set()
  function visit(f) {
    if (!f || seen.has(f.path)) return
    seen.add(f.path)
    getImports(f.content).forEach(imp => visit(resolveImport(imp, f.path, files)))
    out.push(f)
  }
  files.filter(f => f !== root).forEach(f => visit(f))
  visit(root)
  return out
}
function getImports(code) {
  const out = [], re = /from\s+['"]([.][^'"]+)['"]/g; let m
  while ((m = re.exec(code)) !== null) out.push(m[1])
  return out
}
function resolveImport(importPath, fromPath, files) {
  const dir = fromPath.substring(0, fromPath.lastIndexOf('/') + 1)
  const exts = ['.jsx','.tsx','.js','.ts','/index.jsx','/index.js','/index.tsx','/index.ts']
  if (/\.[jt]sx?$/.test(importPath)) {
    const c = normPath(dir + importPath)
    return files.find(f => f.path === c || f.path.endsWith('/'+c) || ('src/'+c)===f.path) || null
  }
  for (const e of exts) {
    const c = normPath(dir + importPath + e)
    const h = files.find(f => f.path === c || f.path.replace(/^src\//,'') === c || ('src/'+c)===f.path)
    if (h) return h
  }
  return null
}
function normPath(p) {
  const out = []; for (const pt of p.split('/')) { if (pt==='..') out.pop(); else if (pt&&pt!=='.') out.push(pt) }
  return out.join('/')
}

// ── Transform ─────────────────────────────────────────────────────────────────
function transformFile(file) {
  let c = file.content
  // Strip imports
  c = c.replace(/^import\s+type\s+[\s\S]*?from\s+['"][^'"]*['"]\s*;?\r?\n?/gm, '')
  c = c.replace(/^import\s+(?:[\w*{}\s,]+)\s+from\s+['"][^'"]*['"]\s*;?\r?\n?/gm, '')
  c = c.replace(/^import\s+['"][^'"]*['"]\s*;?\r?\n?/gm, '')
  c = c.replace(/^\/\/\/\s*<reference[^>]*\/>\s*\r?\n?/gm, '')
  c = c.replace(/\bawait\s+import\s*\(['"][^'"]*['"]\)/g, 'Promise.resolve({})')
  c = c.replace(/\brequire\s*\(['"][^'"]*['"]\)/g, '{}')
  // Strip exports
  c = c.replace(/^export\s+default\s+function\s+/gm, 'function ')
  c = c.replace(/^export\s+default\s+class\s+/gm, 'class ')
  c = c.replace(/^export\s+default\s+async\s+function\s+/gm, 'async function ')
  c = c.replace(/^export\s+default\s+([A-Za-z_$][\w$]*)\s*;?\s*$/gm, '/* re-export: $1 */')
  c = c.replace(/^export\s+default\s+(\{)/gm, 'const _defaultExport = $1')
  c = c.replace(/^export\s+(?:default\s+)?(?:const|let|var)\s+/gm, 'const ')
  c = c.replace(/^export\s+async\s+function\s+/gm, 'async function ')
  c = c.replace(/^export\s+function\s+/gm, 'function ')
  c = c.replace(/^export\s+function\s*\*/gm, 'function*')
  c = c.replace(/^export\s+class\s+/gm, 'class ')
  c = c.replace(/^export\s+abstract\s+class\s+/gm, 'class ')
  c = c.replace(/^export\s*\{[^}]*\}\s*(?:from\s*['"][^'"]*['"]\s*)?;?\r?\n?/gm, '')
  c = c.replace(/^export\s*\*\s*(?:as\s*\w+\s*)?(?:from\s*['"][^'"]*['"]\s*)?;?\r?\n?/gm, '')
  c = c.replace(/^module\.exports\s*=.*/gm, '')
  // Mock API
  if (/['"`]\/api\//.test(c) || /\baxios\.(get|post|put|delete|patch)\s*\(/.test(c)) {
    c = c.replace(/\bawait\s+axios\.(get|post|put|delete|patch)\s*\([^)]*\)/g, "await Promise.resolve({ data:[], status:200 })")
    c = c.replace(/\baxios\.(get|post|put|delete|patch)\s*\([^)]*\)/g, "Promise.resolve({ data:[], status:200 })")
    c = c.replace(/\bawait\s+fetch\s*\([^)]*\)/g, "await Promise.resolve({ ok:true, json:()=>Promise.resolve([]), text:()=>Promise.resolve('') })")
    c = c.replace(/\bfetch\s*\(\s*['"`]\/[^'"`]*['"`][^)]*\)/g, "Promise.resolve({ ok:true, json:()=>Promise.resolve([]) })")
    c = '/* ⚠ API calls mocked */\n' + c
  }
  // Strip TS-only
  c = c.replace(/\/\/\s*@ts-(ignore|expect-error|nocheck).*$/gm, '')
  c = c.replace(/\s+satisfies\s+[\w<>[\]|& ,.]+/g, '')
  c = c.replace(/(\w)!(\s*[.\[(,;\)}\]])/g, '$1$2')
  return c.trim()
}

// ── Root Name ─────────────────────────────────────────────────────────────────
function getRootName(rootFile) {
  const code = rootFile.content; let m
  m = code.match(/\bexport\s+default\s+(?:async\s+)?function\s+([A-Z]\w*)/); if (m) return m[1]
  m = code.match(/\bexport\s+default\s+class\s+([A-Z]\w*)/);                 if (m) return m[1]
  m = code.match(/\bexport\s+default\s+([A-Z]\w*)\s*;?\s*$/m);               if (m) return m[1]
  m = code.match(/^(?:export\s+)?(?:const|let|var)\s+([A-Z]\w*)\s*=/m);      if (m) return m[1]
  m = code.match(/^(?:export\s+)?(?:async\s+)?function\s+([A-Z]\w*)\s*\(/m); if (m) return m[1]
  m = code.match(/^(?:export\s+)?class\s+([A-Z]\w*)/);                        if (m) return m[1]
  return 'App'
}

// ── Merge CSS ─────────────────────────────────────────────────────────────────
function mergeCSS(cssFiles) {
  if (!cssFiles.length) return ''
  return cssFiles.map(f => {
    const clean = f.content
      .replace(/@import\s+(?:url\()?['"][^'"]*['"]\)?[^;]*;/g, '/* @import removed */')
      .replace(/@import\s+['"][^'"]*['"]\s*;/g, '/* @import removed */')
    return `/* ── ${f.path} ── */\n${clean}`
  }).join('\n\n')
}

// ── CDN ───────────────────────────────────────────────────────────────────────
function buildCDN(meta, src) {
  const tags = [], setup = [], babel = []
  if (meta.hasTailwind || src.includes('cdn.tailwindcss')) tags.push('<script src="https://cdn.tailwindcss.com"></script>')
  if (meta.hasLucide || /from\s+['"]lucide-react['"]/.test(src)) {
    tags.push('<script src="https://unpkg.com/lucide-react@0.263.1/dist/umd/lucide-react.min.js"></script>')
    setup.push('if(window.LucideReact){Object.entries(window.LucideReact).forEach(([k,v])=>{if(/^[A-Z]/.test(k))window[k]=v;})}')
  }
  if (meta.hasFramerMotion || /from\s+['"]framer-motion['"]/.test(src)) {
    tags.push('<script src="https://unpkg.com/framer-motion@10.18.0/dist/framer-motion.js"></script>')
    setup.push('if(window.FramerMotion){window.motion=window.FramerMotion.motion;window.AnimatePresence=window.FramerMotion.AnimatePresence;}')
  }
  if (meta.hasRecharts || /from\s+['"]recharts['"]/.test(src)) {
    tags.push('<script src="https://unpkg.com/recharts@2.12.7/umd/Recharts.js"></script>')
    setup.push('if(window.Recharts){["LineChart","BarChart","PieChart","AreaChart","XAxis","YAxis","CartesianGrid","Tooltip","Legend","ResponsiveContainer","Line","Bar","Pie","Area","Cell"].forEach(k=>{if(window.Recharts[k])window[k]=window.Recharts[k];})}')
  }
  if (meta.hasAxios || /from\s+['"]axios['"]/.test(src)) tags.push('<script src="https://unpkg.com/axios@1.7.7/dist/axios.min.js"></script>')
  if (meta.hasDayjs || /from\s+['"]dayjs['"]/.test(src)) tags.push('<script src="https://unpkg.com/dayjs@1.11.13/dayjs.min.js"></script>')
  if (meta.hasLodash || /from\s+['"]lodash['"]/.test(src)) tags.push('<script src="https://unpkg.com/lodash@4.17.21/lodash.min.js"></script>')
  if (/from\s+['"]clsx['"]/.test(src) || /from\s+['"]classnames['"]/.test(src))
    babel.push("const clsx = (...a) => a.flat(10).filter(Boolean).join(' '); const classnames = clsx;")
  if (/from\s+['"]uuid['"]/.test(src))
    babel.push("const uuid = { v4: () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r=Math.random()*16|0; return (c==='x'?r:(r&0x3|0x8)).toString(16); }) };")
  if (meta.hasReactIcons || /from\s+['"]react-icons/.test(src))
    babel.push("const _im={Fa:'★',Hi:'⌂',Md:'◉',Io:'◈',Bi:'⬡',Ri:'◎',Fi:'▤',Ai:'⚙',Bs:'◻',Lu:'✦',Tb:'◈',Rx:'◉'};\nconst _mkI=px=>new Proxy({},{get:(_,n)=>({size=16,color,className,style={}}={})=>React.createElement('span',{style:{fontSize:size,color,display:'inline-flex',alignItems:'center',lineHeight:1,...style},className,title:n},_im[px]||'■')});\nconst FaIcons=_mkI('Fa'),HiIcons=_mkI('Hi'),MdIcons=_mkI('Md'),IoIcons=_mkI('Io'),BiIcons=_mkI('Bi'),RiIcons=_mkI('Ri'),FiIcons=_mkI('Fi'),AiIcons=_mkI('Ai'),LuIcons=_mkI('Lu'),BsIcons=_mkI('Bs');")
  return { tags: tags.join('\n'), setup: setup.join('\n'), babel: babel.join('\n') }
}

// ── Pipeline ──────────────────────────────────────────────────────────────────
function runPipeline(files) {
  const meta = getMeta(files)
  const { jsx, css } = classify(files)
  if (!jsx.length) throw new Error('No JS/JSX source files found')
  const root = findRoot(jsx)
  if (!root) throw new Error('Cannot find root component')
  const ordered = topoSort(jsx, root)
  const mergedCss = mergeCSS(css)
  const allSrc = jsx.map(f => f.content).join('\n')
  const cdn = buildCDN(meta, allSrc)
  const rootName = getRootName(root)
  const safe = rootName.replace(/[^A-Za-z0-9_$]/g, '')

  const parts = []
  // Destructure ALL React APIs at top — CodePen approach
  parts.push(`const { ${REACT_DESTRUCTURE.join(', ')} } = React;`)
  parts.push(`const { createRoot, render: legacyRender } = ReactDOM;`)
  parts.push('')
  if (cdn.babel.trim()) { parts.push('// polyfills'); parts.push(cdn.babel.trim()); parts.push('') }
  for (const f of ordered) { parts.push(`// ── ${f.path} ──`); parts.push(transformFile(f)); parts.push('') }
  parts.push(`// ── Mount ──`)
  parts.push(`(function(){
  var rootEl=document.getElementById('root');
  if(!rootEl){console.error('[Lippid] No #root');return;}
  var RootComp=typeof ${safe}!=='undefined'?${safe}:null;
  if(!RootComp){var fb=['App','Main','Root','Home'];for(var i=0;i<fb.length;i++){try{var c=new Function('return typeof '+fb[i]+'!=="undefined"?'+fb[i]+':null')();if(typeof c==='function'){RootComp=c;break;}}catch(e){}};}
  if(!RootComp){rootEl.innerHTML='<div style="padding:2rem;font-family:monospace;color:#dc2626;font-size:13px;background:#fff;min-height:100vh"><b>⚠ Root not found</b><br><br>Expected: <code>${safe}</code><br><span style="color:#9ca3af;font-size:11px">Download ZIP → npm install → npm run dev</span></div>';return;}
  try{if(typeof createRoot==='function'){createRoot(rootEl).render(React.createElement(RootComp));}else{legacyRender(React.createElement(RootComp),rootEl);}}
  catch(e){rootEl.innerHTML='<div style="padding:2rem;font-family:monospace;color:#dc2626;font-size:12px;background:#fff;min-height:100vh"><b>Render Error</b><br><br><code style="background:#fee2e2;padding:4px 8px;border-radius:4px;white-space:pre-wrap">'+String(e.message).replace(/</g,'&lt;')+'</code></div>';}
})()`)

  const bundle = parts.join('\n')
  const setupScript = cdn.setup.trim() ? `<script>\n${cdn.setup}\n</script>` : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>${esc(meta.name)}</title>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  ${cdn.tags}
  ${setupScript}
  <style>
    *,*::before,*::after{box-sizing:border-box}html,body{margin:0;padding:0}
    body{font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
    #root{min-height:100vh}
    ${mergedCss}
  </style>
</head>
<body>
  <div id="root"></div>
  <div id="__lp" style="position:fixed;bottom:0;left:0;right:0;z-index:99999;background:rgba(10,10,18,.92);border-top:1px solid #1e3a5f;padding:5px 14px;display:flex;align-items:center;gap:10px;font-family:monospace;font-size:11px;color:#60a5fa">
    <span style="background:#3b82f618;border:1px solid #3b82f640;padding:1px 8px;border-radius:100px;font-size:10px">⚛ LIPPID PREVIEW</span>
    <span style="color:#475569;flex:1">${esc(meta.name)} · Babel · simplified</span>
    <button onclick="document.getElementById('__lp').remove()" style="background:none;border:none;color:#475569;cursor:pointer;font-size:15px;padding:0 4px">×</button>
  </div>
  <script>
    window.addEventListener('error',function(e){
      var r=document.getElementById('root');
      if(!r||r.hasChildNodes())return;
      var msg=e.message||'Unknown error', line=e.lineno?'line '+e.lineno:'';
      r.innerHTML='<div style="padding:2rem;font-family:monospace;font-size:12px;color:#dc2626;background:#fff;min-height:100vh;line-height:1.7"><b>⚠ Preview Error</b>'+(line?'<br><span style=\\"color:#9ca3af;font-size:11px\\">'+line+'</span>':'')+'<br><br><code style=\\"background:#fee2e2;border:1px solid #fecaca;padding:8px 12px;border-radius:6px;display:block;white-space:pre-wrap;font-size:11px\\">'+msg.replace(/</g,'&lt;')+'</code><br><span style=\\"color:#9ca3af;font-size:11px\\">Download ZIP → npm install → npm run dev</span></div>';
    });
  </script>
  <script type="text/babel" data-presets="react" data-type="module">
${bundle}
  </script>
</body>
</html>`
}

function buildFallback(files, reason) {
  let name='React Project'; try{const p=files.find(f=>f.path==='package.json');if(p)name=JSON.parse(p.content).name||name}catch{}
  const comps=files.filter(f=>/\.(jsx|tsx)$/.test(f.path))
  const rows=files.map(f=>`<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid #111;font-size:11px;color:#8b99b0"><span style="width:6px;height:6px;border-radius:50%;background:${/\.(jsx|tsx)$/.test(f.path)?'#22d3ee':f.path.endsWith('.css')?'#8b5cf6':'#f59e0b'};flex-shrink:0;display:inline-block"></span>${esc(f.path)}</div>`).join('')
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:monospace;background:#0a0a0a;color:#e2e8f0;padding:1.5rem;font-size:13px;line-height:1.5}</style></head><body>
<div style="display:flex;align-items:center;gap:10px;margin-bottom:1.5rem;padding-bottom:1rem;border-bottom:1px solid #1f2937"><span style="font-size:20px">⚛</span><strong>${esc(name)}</strong><span style="background:#22d3ee12;color:#22d3ee;border:1px solid #22d3ee30;padding:2px 10px;border-radius:100px;font-size:10px">React·${comps.length}</span></div>
<div style="background:#fef3c708;border:1px solid #f59e0b30;border-radius:8px;padding:14px;margin-bottom:1.5rem;font-size:12px;color:#fbbf24;line-height:1.8">⚠ ${esc(reason||'unknown')}<br><br><code style="background:#1f2937;padding:2px 6px;border-radius:3px">npm install</code> → <code style="background:#1f2937;padding:2px 6px;border-radius:3px">npm run dev</code></div>
${rows}</body></html>`
}
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
