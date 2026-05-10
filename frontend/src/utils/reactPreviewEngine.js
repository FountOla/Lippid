/**
 * ─────────────────────────────────────────────────────────────────────────────
 * LIPPID REACT PREVIEW ENGINE  v4.0
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Root cause of "Script error." fixed:
 *   1. iframe sandbox="allow-scripts" ONLY (no allow-same-origin)
 *      — allow-same-origin made CDN script errors opaque ("Script error.")
 *   2. React APIs resolved via destructuring at TOP of bundle, not regex
 *      — "const { useState, createContext } = React" at line 1
 *      — NO regex substitution on user code → no false positives
 *   3. eval() removed from mount — root name hardcoded directly
 *   4. Full Babel error surface — errors shown with line numbers inside iframe
 *
 * CodePen approach (proven):
 *   ┌─────────────────────────────────────────────────────┐
 *   │  <script>                                           │
 *   │    // React globals destructured at top             │
 *   │    const { useState, useEffect, ... } = React;     │
 *   │    const { createRoot } = ReactDOM;                 │
 *   │                                                     │
 *   │    // All components — imports stripped, exports    │
 *   │    // stripped, everything in the same scope        │
 *   │    function Navbar() { ... }                        │
 *   │    function Cart() { ... }                          │
 *   │    function App() { ... }                           │
 *   │                                                     │
 *   │    // Mount                                         │
 *   │    createRoot(document.getElementById('root'))      │
 *   │      .render(<App />);                              │
 *   │  </script>                                          │
 *   └─────────────────────────────────────────────────────┘
 * ─────────────────────────────────────────────────────────────────────────────
 */

// All React hooks + APIs we destructure at the top of every bundle
const REACT_DESTRUCTURE = [
  'useState', 'useEffect', 'useCallback', 'useMemo', 'useRef',
  'useContext', 'useReducer', 'useLayoutEffect', 'useId',
  'useTransition', 'useDeferredValue', 'useImperativeHandle',
  'useInsertionEffect', 'useSyncExternalStore', 'useDebugValue',
  'createContext', 'forwardRef', 'memo', 'lazy', 'Suspense',
  'Fragment', 'StrictMode', 'cloneElement', 'createElement',
  'Children', 'createRef', 'isValidElement', 'Component',
  'PureComponent', 'createPortal',
]

// ─── Public API ───────────────────────────────────────────────────────────────

export function buildReactPreview(files) {
  try {
    return {
      type: 'iframe',
      simplified: true,
      content: runPipeline(files),
    }
  } catch (err) {
    console.warn('[LippidPreview v4]', err.message)
    return {
      type: 'iframe',
      simplified: true,
      fallback: true,
      content: buildFallback(files, err.message),
    }
  }
}

// ─── 1. Package metadata ──────────────────────────────────────────────────────

function getMeta(files) {
  let pkg = {}
  try {
    const p = files.find(f => f.path === 'package.json')
    if (p) pkg = JSON.parse(p.content)
  } catch {}
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  return {
    name: pkg.name || 'React App',
    deps,
    hasTailwind:    !!deps.tailwindcss,
    hasReactIcons:  !!deps['react-icons'],
    hasLucide:      !!deps['lucide-react'],
    hasFramerMotion:!!deps['framer-motion'],
    hasRecharts:    !!deps.recharts,
    hasDayjs:       !!deps.dayjs,
    hasLodash:      !!deps.lodash,
    hasAxios:       !!deps.axios,
  }
}

// ─── 2. Classify files ────────────────────────────────────────────────────────

function classify(files) {
  const jsx = [], css = []
  for (const f of files) {
    // Skip tooling / test files
    if (/node_modules|\.test\.|\.spec\.|\.d\.ts$/.test(f.path)) continue
    if (/vite\.config|webpack\.config|babel\.config|jest\.config|rollup\.config/.test(f.path)) continue
    // Skip entry-point files that are ONLY ReactDOM.render calls
    if (/^(?:src\/)?(?:main|index)\.[jt]sx?$/.test(f.path)) {
      const c = f.content || ''
      if ((c.includes('ReactDOM') || c.includes('createRoot')) &&
          !c.includes('export default') && !c.includes('export const')) continue
    }
    if (/\.(jsx|tsx|js|ts)$/.test(f.path)) jsx.push(f)
    else if (f.path.endsWith('.css')) css.push(f)
  }
  return { jsx, css }
}

// ─── 3. Find root component ───────────────────────────────────────────────────

function findRoot(files) {
  const priority = [
    f => f.path === 'src/App.jsx',
    f => f.path === 'src/App.tsx',
    f => f.path === 'src/App.js',
    f => f.path === 'App.jsx',
    f => f.path === 'App.tsx',
    f => f.path === 'App.js',
    f => f.path.endsWith('/App.jsx'),
    f => f.path.endsWith('/App.tsx'),
    f => f.path.endsWith('/App.js'),
    f => /\.(jsx|tsx)$/.test(f.path) && /\bapp\b/i.test(f.path.split('/').pop()),
    f => /\.(jsx|tsx)$/.test(f.path),
    f => /\.js$/.test(f.path) && !f.path.endsWith('.config.js'),
  ]
  for (const test of priority) {
    const hit = files.find(test)
    if (hit) return hit
  }
  return files[0] || null
}

// ─── 4. Topological sort ──────────────────────────────────────────────────────

function topoSort(files, root) {
  const ordered = []
  const visited = new Set()

  function visit(file) {
    if (!file || visited.has(file.path)) return
    visited.add(file.path)
    // Visit all local dependencies first (depth-first)
    for (const imp of getLocalImportPaths(file.content)) {
      visit(resolveLocalImport(imp, file.path, files))
    }
    ordered.push(file)
  }

  // Non-root files first, root last — ensures App is at the bottom
  for (const f of files) {
    if (f.path !== root.path) visit(f)
  }
  visit(root)
  return ordered
}

function getLocalImportPaths(code) {
  const paths = []
  // Match: from './foo' or from '../bar/baz'
  const re = /from\s+['"]([.][^'"]+)['"]/g
  let m
  while ((m = re.exec(code)) !== null) paths.push(m[1])
  return paths
}

function resolveLocalImport(importPath, fromPath, allFiles) {
  const dir  = fromPath.substring(0, fromPath.lastIndexOf('/') + 1)
  const exts = ['.jsx', '.tsx', '.js', '.ts',
                '/index.jsx', '/index.js', '/index.tsx', '/index.ts']

  // Already has extension
  if (/\.[jt]sx?$/.test(importPath)) {
    const cand = normPath(dir + importPath)
    return allFiles.find(f =>
      f.path === cand ||
      f.path.endsWith('/' + cand) ||
      ('src/' + cand) === f.path
    ) || null
  }

  // Try appending extensions
  for (const ext of exts) {
    const cand = normPath(dir + importPath + ext)
    const hit  = allFiles.find(f =>
      f.path === cand ||
      f.path.replace(/^src\//, '') === cand ||
      ('src/' + cand) === f.path
    )
    if (hit) return hit
  }
  return null
}

function normPath(p) {
  const parts = p.split('/')
  const out = []
  for (const pt of parts) {
    if (pt === '..') out.pop()
    else if (pt && pt !== '.') out.push(pt)
  }
  return out.join('/')
}

// ─── 5. Transform a single file ───────────────────────────────────────────────
//
// What we do:
//   A. Strip all import statements
//   B. Strip/simplify export keywords (keep the declaration itself)
//   C. Mock API calls
//   D. Strip TypeScript-only syntax that Babel can't handle
//
// What we do NOT do:
//   ✗ Prefix React.useState etc. — handled by destructuring at bundle top
//   ✗ Rename functions or touch user identifiers

function transformFile(file) {
  let code = file.content

  // ── A. Strip imports ────────────────────────────────────────────────────
  // TypeScript type imports
  code = code.replace(/^import\s+type\s+[\s\S]*?from\s+['"][^'"]*['"]\s*;?\r?\n?/gm, '')
  // Named + default imports: import X from '...' / import { X, Y } from '...'
  code = code.replace(/^import\s+(?:[\w*{}\s,]+)\s+from\s+['"][^'"]*['"]\s*;?\r?\n?/gm, '')
  // Side-effect imports: import './styles.css'
  code = code.replace(/^import\s+['"][^'"]*['"]\s*;?\r?\n?/gm, '')
  // TypeScript triple-slash references
  code = code.replace(/^\/\/\/\s*<reference[^>]*\/>\s*\r?\n?/gm, '')
  // Dynamic import() → empty object
  code = code.replace(/\bawait\s+import\s*\(['"][^'"]*['"]\)/g, 'Promise.resolve({})')
  // require()
  code = code.replace(/\brequire\s*\(['"][^'"]*['"]\)/g, '{}')

  // ── B. Strip/simplify exports ───────────────────────────────────────────
  // export default function Foo() → function Foo()
  code = code.replace(/^export\s+default\s+function\s+/gm, 'function ')
  // export default class Foo → class Foo
  code = code.replace(/^export\s+default\s+class\s+/gm, 'class ')
  // export default async function → async function
  code = code.replace(/^export\s+default\s+async\s+function\s+/gm, 'async function ')
  // export default ArrowComp (bare identifier re-export)
  // Keep the name accessible — just remove the export default keyword
  code = code.replace(/^export\s+default\s+([A-Za-z_$][\w$]*)\s*;?\s*$/gm, '/* re-export: $1 */')
  // export default { ... }  — object default export
  code = code.replace(/^export\s+default\s+(\{)/gm, 'const _defaultExport = $1')
  // export const/let/var
  code = code.replace(/^export\s+(?:default\s+)?(?:const|let|var)\s+/gm, 'const ')
  // export async function
  code = code.replace(/^export\s+async\s+function\s+/gm, 'async function ')
  // export function
  code = code.replace(/^export\s+function\s+/gm, 'function ')
  // export function* (generator)
  code = code.replace(/^export\s+function\s*\*/gm, 'function*')
  // export class
  code = code.replace(/^export\s+class\s+/gm, 'class ')
  // export abstract class (TypeScript)
  code = code.replace(/^export\s+abstract\s+class\s+/gm, 'class ')
  // Remove bare re-export blocks: export { A, B } or export { A } from './foo'
  code = code.replace(/^export\s*\{[^}]*\}\s*(?:from\s*['"][^'"]*['"]\s*)?;?\r?\n?/gm, '')
  // export * from or export * as X from
  code = code.replace(/^export\s*\*\s*(?:as\s*\w+\s*)?(?:from\s*['"][^'"]*['"]\s*)?;?\r?\n?/gm, '')
  // CommonJS module.exports
  code = code.replace(/^module\.exports\s*=.*/gm, '')

  // ── C. Mock API calls ───────────────────────────────────────────────────
  const hasAPI = /['"`]\/api\//.test(code) ||
                 /\baxios\.(get|post|put|delete|patch)\s*\(/.test(code) ||
                 /\bfetch\s*\(\s*['"`]\//.test(code)
  if (hasAPI) {
    // await axios.METHOD(...)
    code = code.replace(
      /\bawait\s+axios\.(get|post|put|delete|patch)\s*\([^)]*\)/g,
      'await Promise.resolve({ data: [], status: 200 })'
    )
    // axios.METHOD(...).then(...)
    code = code.replace(
      /\baxios\.(get|post|put|delete|patch)\s*\([^)]*\)/g,
      'Promise.resolve({ data: [], status: 200 })'
    )
    // await fetch('/api/...')
    code = code.replace(
      /\bawait\s+fetch\s*\(\s*['"`][^'"`]*['"`][^)]*\)/g,
      "await Promise.resolve({ ok: true, json: () => Promise.resolve([]), text: () => Promise.resolve('') })"
    )
    // fetch('/api/...').then(...)
    code = code.replace(
      /\bfetch\s*\(\s*['"`]\/[^'"`]*['"`][^)]*\)/g,
      "Promise.resolve({ ok: true, json: () => Promise.resolve([]) })"
    )
    code = '/* ⚠ API calls mocked in preview */\n' + code
  }

  // ── D. Strip TypeScript-only syntax ────────────────────────────────────
  // @ts-ignore / @ts-expect-error comments
  code = code.replace(/\/\/\s*@ts-(ignore|expect-error|nocheck|check).*$/gm, '')
  // satisfies keyword (TS 4.9+): value satisfies Type → value
  code = code.replace(/\s+satisfies\s+[\w<>[\]|& ,.]+/g, '')
  // non-null assertion: foo! → foo
  // Careful: don't strip != or !==
  code = code.replace(/(\w)\!(\s*[\.\[\(,;\)\}])/g, '$1$2')

  return code.trim()
}

// ─── 6. Extract root component name ──────────────────────────────────────────
// Called on the ORIGINAL file (before transform) to find the name to mount

function getRootName(rootFile) {
  const code = rootFile.content
  let m

  // export default function App
  m = code.match(/\bexport\s+default\s+(?:async\s+)?function\s+([A-Z]\w*)/)
  if (m) return m[1]

  // export default class App
  m = code.match(/\bexport\s+default\s+class\s+([A-Z]\w*)/)
  if (m) return m[1]

  // const App = ... ; export default App
  m = code.match(/\bexport\s+default\s+([A-Z]\w*)\s*;?\s*$/)
  if (m) return m[1]

  // const App = () => or function App()  (top-level)
  m = code.match(/^(?:export\s+)?(?:const|let|var)\s+([A-Z]\w*)\s*=/m)
  if (m) return m[1]

  // function App()
  m = code.match(/^(?:export\s+)?(?:async\s+)?function\s+([A-Z]\w*)\s*\(/m)
  if (m) return m[1]

  // class App
  m = code.match(/^(?:export\s+)?class\s+([A-Z]\w*)/)
  if (m) return m[1]

  return 'App'
}

// ─── 7. Merge CSS ─────────────────────────────────────────────────────────────

function mergeCSS(cssFiles) {
  if (!cssFiles.length) return ''
  return cssFiles.map(f => {
    // Strip @import — can't resolve in inline context
    const clean = f.content
      .replace(/@import\s+(?:url\()?['"][^'"]*['"]\)?[^;]*;/g, '/* @import removed */')
      .replace(/@import\s+['"][^'"]*['"]\s*;/g, '/* @import removed */')
    return `/* ── ${f.path} ── */\n${clean}`
  }).join('\n\n')
}

// ─── 8. CDN resolution ────────────────────────────────────────────────────────

function buildCDN(meta, allSourceCode) {
  const cdnTags = []
  const setupCode = []    // Regular JS (runs before Babel block)
  const babelSetup = []   // Runs inside the Babel block

  // Tailwind CSS
  if (meta.hasTailwind || allSourceCode.includes('cdn.tailwindcss')) {
    cdnTags.push('<script src="https://cdn.tailwindcss.com"></script>')
  }

  // Lucide React
  if (meta.hasLucide || /from\s+['"]lucide-react['"]/.test(allSourceCode)) {
    cdnTags.push('<script src="https://unpkg.com/lucide-react@0.263.1/dist/umd/lucide-react.min.js"></script>')
    setupCode.push(`
if (window.LucideReact) {
  Object.entries(window.LucideReact).forEach(([k, v]) => {
    if (/^[A-Z]/.test(k)) window[k] = v;
  });
}`)
  }

  // Framer Motion
  if (meta.hasFramerMotion || /from\s+['"]framer-motion['"]/.test(allSourceCode)) {
    cdnTags.push('<script src="https://unpkg.com/framer-motion@10.18.0/dist/framer-motion.js"></script>')
    setupCode.push(`
if (window.FramerMotion) {
  window.motion = window.FramerMotion.motion;
  window.AnimatePresence = window.FramerMotion.AnimatePresence;
  window.useAnimation = window.FramerMotion.useAnimation;
  window.useInView = window.FramerMotion.useInView;
  window.useMotionValue = window.FramerMotion.useMotionValue;
  window.useSpring = window.FramerMotion.useSpring;
}`)
  }

  // Recharts
  if (meta.hasRecharts || /from\s+['"]recharts['"]/.test(allSourceCode)) {
    cdnTags.push('<script src="https://unpkg.com/recharts@2.12.7/umd/Recharts.js"></script>')
    setupCode.push(`
if (window.Recharts) {
  ['LineChart','BarChart','PieChart','AreaChart','RadarChart','ComposedChart',
   'ScatterChart','Line','Bar','Pie','Area','Radar','Scatter','XAxis','YAxis',
   'ZAxis','CartesianGrid','Tooltip','Legend','ResponsiveContainer','Cell',
   'LabelList','ReferenceLine','ReferenceArea','Brush','ErrorBar'
  ].forEach(k => { if (window.Recharts[k]) window[k] = window.Recharts[k]; });
}`)
  }

  // Axios
  if (meta.hasAxios || /from\s+['"]axios['"]/.test(allSourceCode)) {
    cdnTags.push('<script src="https://unpkg.com/axios@1.7.7/dist/axios.min.js"></script>')
  }

  // Dayjs
  if (meta.hasDayjs || /from\s+['"]dayjs['"]/.test(allSourceCode)) {
    cdnTags.push('<script src="https://unpkg.com/dayjs@1.11.13/dayjs.min.js"></script>')
  }

  // Lodash
  if (meta.hasLodash || /from\s+['"]lodash['"]/.test(allSourceCode)) {
    cdnTags.push('<script src="https://unpkg.com/lodash@4.17.21/lodash.min.js"></script>')
  }

  // clsx / classnames — tiny inline polyfill
  if (/from\s+['"]clsx['"]/.test(allSourceCode) || /from\s+['"]classnames['"]/.test(allSourceCode)) {
    babelSetup.push(`const clsx = (...args) => args.flat(10).filter(Boolean).join(' ');
const classnames = clsx;`)
  }

  // uuid v4 — inline polyfill
  if (/from\s+['"]uuid['"]/.test(allSourceCode)) {
    babelSetup.push(`const uuid = {
  v4: () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  })
};`)
  }

  // react-icons — emoji stub polyfill
  if (meta.hasReactIcons || /from\s+['"]react-icons/.test(allSourceCode)) {
    babelSetup.push(`
// react-icons polyfill: emoji fallbacks
const _iconMap = {Fa:'★',Hi:'⌂',Md:'◉',Io:'◈',Bi:'⬡',Ri:'◎',Fi:'▤',Ai:'⚙',Bs:'◻',Go:'⬤',Si:'◆',Ti:'◇',Lu:'✦',Tb:'◈',Rx:'◉'};
const _makeIcons = (prefix) => new Proxy({}, {
  get: (_, name) => ({ size = 16, color, className, style } = {}) =>
    React.createElement('span', {
      style: { fontSize: size, color, display: 'inline-flex', alignItems: 'center', lineHeight: 1, ...style },
      className, title: name,
    }, _iconMap[prefix] || '■')
});
const FaIcons = _makeIcons('Fa'), HiIcons = _makeIcons('Hi'), MdIcons = _makeIcons('Md');
const IoIcons = _makeIcons('Io'), BiIcons = _makeIcons('Bi'), RiIcons = _makeIcons('Ri');
const FiIcons = _makeIcons('Fi'), AiIcons = _makeIcons('Ai'), LuIcons = _makeIcons('Lu');
const BsIcons = _makeIcons('Bs'), RxIcons = _makeIcons('Rx'), TbIcons = _makeIcons('Tb');`)
  }

  return {
    cdnTags: cdnTags.join('\n'),
    setupCode: setupCode.join('\n'),
    babelSetup: babelSetup.join('\n'),
  }
}

// ─── 9. Main pipeline ─────────────────────────────────────────────────────────

function runPipeline(files) {
  const meta         = getMeta(files)
  const { jsx, css } = classify(files)

  if (!jsx.length) throw new Error('No JS/JSX source files found in project')

  const root = findRoot(jsx)
  if (!root) throw new Error('Cannot find root component (App.jsx / App.tsx)')

  const ordered   = topoSort(jsx, root)
  const mergedCss = mergeCSS(css)
  const allSrc    = jsx.map(f => f.content).join('\n')
  const cdn       = buildCDN(meta, allSrc)
  const rootName  = getRootName(root)

  // Build the single Babel script bundle
  const bundleParts = []

  // ── Destructure ALL React APIs at the very top ──────────────────────────
  // This is the CodePen approach: no regex replacements needed on user code
  bundleParts.push(`// React APIs — destructured so they work without "React." prefix`)
  bundleParts.push(`const { ${REACT_DESTRUCTURE.join(', ')} } = React;`)
  bundleParts.push(`const { createRoot, render: legacyRender } = ReactDOM;`)
  bundleParts.push('')

  // ── CDN polyfills (clsx, uuid, react-icons stubs) ──────────────────────
  if (cdn.babelSetup.trim()) {
    bundleParts.push('// ── Polyfills ──')
    bundleParts.push(cdn.babelSetup.trim())
    bundleParts.push('')
  }

  // ── Transformed component files in dependency order ────────────────────
  for (const file of ordered) {
    bundleParts.push(`// ── ${file.path} ──`)
    bundleParts.push(transformFile(file))
    bundleParts.push('')
  }

  // ── Mount — no eval(), rootName is hardcoded from static analysis ───────
  bundleParts.push('// ── Mount ──')
  bundleParts.push(buildMountScript(rootName))

  const bundle = bundleParts.join('\n')

  return buildHTMLShell({ meta, mergedCss, cdn, bundle })
}

// ─── 10. Mount script ─────────────────────────────────────────────────────────
// No eval() — rootName is statically known from source analysis

function buildMountScript(rootName) {
  // Escape for safe injection into template literal
  const safeName = rootName.replace(/[^A-Za-z0-9_$]/g, '')

  return `
(function() {
  var rootEl = document.getElementById('root');
  if (!rootEl) { console.error('[Lippid] No #root element found'); return; }

  // rootName is statically determined from source analysis
  var RootComponent = typeof ${safeName} !== 'undefined' ? ${safeName} : null;

  // Fallback: try other common root names if the detected one isn't in scope
  if (!RootComponent) {
    var fallbacks = ['App', 'Main', 'Root', 'Home', 'Application', 'Index'];
    for (var i = 0; i < fallbacks.length; i++) {
      try {
        // Use Function constructor to avoid eval() — safer in strict mode
        var candidate = new Function('return typeof ' + fallbacks[i] + ' !== "undefined" ? ' + fallbacks[i] + ' : null')();
        if (typeof candidate === 'function') { RootComponent = candidate; break; }
      } catch(e) { /* try next */ }
    }
  }

  if (!RootComponent || typeof RootComponent !== 'function') {
    rootEl.innerHTML = [
      '<div style="padding:2rem;font-family:monospace;font-size:13px;color:#dc2626;background:#fff;min-height:100vh;line-height:1.7">',
      '<strong>⚠ Root component not found</strong><br><br>',
      'Detected name: <code style="background:#fee2e2;padding:2px 6px;border-radius:3px">${safeName}</code><br>',
      'Make sure your root component is the default export of App.jsx<br><br>',
      '<span style="color:#9ca3af;font-size:11px">Download ZIP → npm install → npm run dev for full preview</span>',
      '</div>'
    ].join('');
    return;
  }

  try {
    if (typeof createRoot === 'function') {
      createRoot(rootEl).render(React.createElement(RootComponent));
    } else {
      legacyRender(React.createElement(RootComponent), rootEl);
    }
  } catch (e) {
    rootEl.innerHTML = [
      '<div style="padding:2rem;font-family:monospace;font-size:12px;color:#dc2626;background:#fff;min-height:100vh;line-height:1.7">',
      '<strong>Render Error</strong><br><br>',
      '<code style="background:#fee2e2;padding:4px 8px;border-radius:4px;display:block;white-space:pre-wrap;font-size:11px">',
      String(e.message || e).replace(/</g, '&lt;').replace(/>/g, '&gt;'),
      '</code><br>',
      '<span style="color:#9ca3af;font-size:11px">Download ZIP → npm install → npm run dev</span>',
      '</div>'
    ].join('');
  }
})();`
}

// ─── 11. HTML shell ───────────────────────────────────────────────────────────

function buildHTMLShell({ meta, mergedCss, cdn, bundle }) {
  // Preview banner (dismissable)
  const banner = `
<div id="__lp_banner" style="
  position:fixed;bottom:0;left:0;right:0;z-index:99999;
  background:rgba(10,10,18,0.92);border-top:1px solid #1e3a5f;
  padding:5px 14px;display:flex;align-items:center;gap:10px;
  font-family:ui-monospace,'Cascadia Code','JetBrains Mono',monospace;font-size:11px;color:#60a5fa;
">
  <span style="background:#3b82f618;border:1px solid #3b82f640;padding:1px 8px;border-radius:100px;font-size:10px;white-space:nowrap">⚛ LIPPID PREVIEW</span>
  <span style="color:#475569;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHTML(meta.name)} · Babel · simplified preview</span>
  <button onclick="document.getElementById('__lp_banner').remove()" style="background:none;border:none;color:#475569;cursor:pointer;font-size:15px;padding:0 4px;flex-shrink:0;line-height:1">×</button>
</div>`

  // Babel error interceptor — shows useful errors inside the preview
  const errorHandler = `
<script>
// Show Babel/runtime errors inside the iframe (not just "Script error.")
window.addEventListener('error', function(event) {
  var root = document.getElementById('root');
  if (!root) return;
  var msg  = event.message || 'Unknown error';
  var file = event.filename ? event.filename.split('/').pop() : '';
  var line = event.lineno || '';
  root.innerHTML = [
    '<div style="padding:2rem;font-family:ui-monospace,monospace;font-size:12px;color:#dc2626;background:#fff;min-height:100vh;line-height:1.7">',
    '<strong style="font-size:14px">⚠ Preview Error</strong>',
    file || line ? '<br><span style="color:#9ca3af;font-size:11px">' + (file ? file + ' ' : '') + (line ? 'line ' + line : '') + '</span>' : '',
    '<br><br>',
    '<code style="background:#fee2e2;border:1px solid #fecaca;padding:8px 12px;border-radius:6px;display:block;white-space:pre-wrap;color:#dc2626;font-size:11px;line-height:1.6">',
    msg.replace(/</g,'&lt;').replace(/>/g,'&gt;'),
    '</code>',
    '<br>',
    '<span style="color:#9ca3af;font-size:11px">Some patterns require a dev server.<br>Download ZIP → npm install → npm run dev</span>',
    '</div>'
  ].join('');
});
</script>`

  // CDN setup script (runs BEFORE Babel, outside the Babel block)
  const setupScript = cdn.setupCode.trim()
    ? `<script>\n${cdn.setupCode.trim()}\n</script>`
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escHTML(meta.name)}</title>

  <!-- React 18 UMD — exposes window.React and window.ReactDOM -->
  <script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>

  <!-- Babel Standalone — transpiles JSX + modern JS in the browser -->
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>

  <!-- Project CDN dependencies (auto-detected) -->
  ${cdn.cdnTags}

  <!-- CDN globals setup (lucide, framer-motion, recharts etc.) -->
  ${setupScript}

  <style>
    /* ── Base reset ── */
    *, *::before, *::after { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body {
      font-family: system-ui, -apple-system, BlinkMacSystemFont,
                   'Segoe UI', Roboto, 'Helvetica Neue', sans-serif;
    }
    #root { min-height: 100vh; }

    /* ── Project CSS ── */
    ${mergedCss}
  </style>
</head>
<body>
  <div id="root"></div>

  ${banner}
  ${errorHandler}

  <!--
    ┌──────────────────────────────────────────────────────────────────┐
    │  SINGLE Babel block — CodePen/JSFiddle style                     │
    │  • All React APIs destructured at top (no regex transforms)      │
    │  • All components in ONE scope (no isolation issues)             │
    │  • Babel transpiles JSX + ES2024 in one pass                     │
    └──────────────────────────────────────────────────────────────────┘
  -->
  <script type="text/babel"
    data-presets="react"
    data-type="module">
${bundle}
  </script>

</body>
</html>`
}

// ─── Fallback HTML ────────────────────────────────────────────────────────────

function buildFallback(files, reason) {
  let name = 'React Project'
  try {
    const p = files.find(f => f.path === 'package.json')
    if (p) name = JSON.parse(p.content).name || name
  } catch {}

  const compFiles = files.filter(f => /\.(jsx|tsx)$/.test(f.path))

  const fileRows = files.map(f => {
    const color = /\.(jsx|tsx)$/.test(f.path) ? '#22d3ee'
                : f.path.endsWith('.css')      ? '#8b5cf6'
                : '#f59e0b'
    return `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid #111;font-size:11px;color:#8b99b0">
      <span style="width:6px;height:6px;border-radius:50%;background:${color};flex-shrink:0;display:inline-block"></span>
      ${escHTML(f.path)}
    </div>`
  }).join('')

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:ui-monospace,monospace;background:#0a0a0a;color:#e2e8f0;padding:1.5rem;font-size:13px;line-height:1.5}
  </style>
</head>
<body>
  <div style="display:flex;align-items:center;gap:10px;margin-bottom:1.5rem;padding-bottom:1rem;border-bottom:1px solid #1f2937">
    <span style="font-size:20px">⚛</span>
    <strong style="font-size:14px">${escHTML(name)}</strong>
    <span style="background:#22d3ee12;color:#22d3ee;border:1px solid #22d3ee30;padding:2px 10px;border-radius:100px;font-size:10px">
      React · ${compFiles.length} component${compFiles.length !== 1 ? 's' : ''}
    </span>
  </div>

  <div style="background:#fef3c708;border:1px solid #f59e0b30;border-radius:8px;padding:14px;margin-bottom:1.5rem;font-size:12px;color:#fbbf24;line-height:1.8">
    ⚠ Preview generation issue:<br>
    <code style="color:#9ca3af;font-size:11px">${escHTML(reason || 'Unknown error')}</code>
    <br><br>
    Run locally after download:<br>
    <code style="background:#1f2937;padding:2px 7px;border-radius:3px">npm install</code>
    &nbsp;→&nbsp;
    <code style="background:#1f2937;padding:2px 7px;border-radius:3px">npm run dev</code>
  </div>

  <div style="color:#4a5568;font-size:10px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:8px">
    All Files (${files.length})
  </div>
  ${fileRows}
</body>
</html>`
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function escHTML(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
