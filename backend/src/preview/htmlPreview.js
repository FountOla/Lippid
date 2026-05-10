/**
 * HTML Preview Generator
 * Inlines CSS/JS into the HTML for iframe rendering
 * ⚠️ Content is served inside a sandboxed iframe — no server execution
 */

export function generateHTMLPreview(files) {
  const htmlFile = files.find(f =>
    f.path === 'index.html' ||
    f.path.endsWith('/index.html') ||
    (f.path.endsWith('.html') && !f.path.includes('node_modules'))
  )

  const cssFiles = files.filter(f => f.path.endsWith('.css') && !f.path.includes('node_modules'))
  const jsFiles = files.filter(f =>
    (f.path.endsWith('.js') || f.path.endsWith('.mjs')) &&
    !f.path.includes('node_modules') &&
    !f.path.endsWith('.config.js') &&
    !f.path.endsWith('.min.js')
  )

  if (!htmlFile) {
    // Build synthetic page from available CSS/JS
    const cssBlocks = cssFiles.map(f => `<style>/* ${escHtml(f.path)} */\n${f.content}</style>`).join('\n')
    const jsBlocks = jsFiles.map(f => `<script>/* ${escHtml(f.path)} */\ntry {\n${f.content}\n} catch(e) { console.warn(e); }</script>`).join('\n')

    return {
      type: 'iframe',
      content: `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Preview</title>
  ${cssBlocks}
</head>
<body>
  <div style="padding:1rem;font-family:system-ui;color:#888;font-size:13px;border:1px dashed #ccc;border-radius:8px;margin:1rem">
    No index.html found — styles and scripts loaded
  </div>
  ${jsBlocks}
</body>
</html>`,
    }
  }

  // Inline CSS references
  let html = htmlFile.content
  for (const css of cssFiles) {
    const name = css.path.split('/').pop()
    const regex = new RegExp(`<link[^>]+href=["'][./]*${escRegex(name)}["'][^>]*>`, 'gi')
    html = html.replace(regex, `<style>/* ${escHtml(css.path)} */\n${css.content}\n</style>`)
  }

  // Inline JS references
  for (const js of jsFiles) {
    const name = js.path.split('/').pop()
    const regex = new RegExp(`<script[^>]+src=["'][./]*${escRegex(name)}["'][^>]*></script>`, 'gi')
    html = html.replace(regex, `<script>/* ${escHtml(js.path)} */\ntry {\n${js.content}\n} catch(e) { console.warn(e); }\n</script>`)
  }

  return { type: 'iframe', content: html }
}

function escHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
