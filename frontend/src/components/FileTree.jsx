import React, { useState } from 'react'
import { getLanguageColor } from '../utils/sanitize.js'

export default function FileTree({ files, selectedFile, onSelectFile }) {
  const [expanded, setExpanded] = useState(true)

  if (!files || files.length === 0) return null

  // Build tree structure from flat file list
  const tree = buildTree(files)
  const totalSize = files.reduce((sum, f) => sum + (f.size || 0), 0)

  return (
    <div className="file-tree">
      <div className="ft-header" onClick={() => setExpanded(!expanded)}>
        <span className="ft-toggle">{expanded ? '▾' : '▸'}</span>
        <span className="ft-title">PROJECT FILES</span>
        <span className="ft-count">{files.length}</span>
        <span className="ft-size">{formatBytes(totalSize)}</span>
      </div>

      {expanded && (
        <div className="ft-body">
          <TreeNode
            node={tree}
            depth={0}
            files={files}
            selectedFile={selectedFile}
            onSelectFile={onSelectFile}
          />
        </div>
      )}

      <style>{`
        .file-tree {
          border: 1px solid var(--border);
          border-radius: var(--radius-md);
          overflow: hidden;
          font-size: 11px;
        }
        .ft-header {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 8px 10px;
          background: var(--bg-card);
          border-bottom: 1px solid var(--border);
          cursor: pointer;
          user-select: none;
        }
        .ft-header:hover { background: var(--bg-hover); }
        .ft-toggle { color: var(--text-muted); font-size: 10px; }
        .ft-title { font-weight: 600; color: var(--text-secondary); letter-spacing: 0.05em; flex: 1; }
        .ft-count { 
          background: var(--bg-elevated);
          border: 1px solid var(--border);
          padding: 1px 6px;
          border-radius: 100px;
          color: var(--text-muted);
        }
        .ft-size { color: var(--text-muted); }
        .ft-body {
          background: var(--bg-secondary);
          max-height: 220px;
          overflow-y: auto;
        }
      `}</style>
    </div>
  )
}

function TreeNode({ node, depth, files, selectedFile, onSelectFile }) {
  const [open, setOpen] = useState(true)

  if (node.type === 'file') {
    const file = files.find(f => f.path === node.path)
    const isSelected = selectedFile === node.path
    const langColor = getLanguageColor(file?.language || 'text')

    return (
      <div
        className={`tree-file ${isSelected ? 'tree-file-selected' : ''}`}
        style={{ paddingLeft: `${depth * 14 + 10}px` }}
        onClick={() => onSelectFile && onSelectFile(node.path)}
      >
        <span className="tree-file-dot" style={{ background: langColor }} />
        <span className="tree-file-name">{node.name}</span>
        {file && <span className="tree-file-size">{formatBytes(file.size || 0)}</span>}
        <style>{`
          .tree-file {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 4px 10px;
            cursor: pointer;
            border-bottom: 1px solid #0a0a0a;
          }
          .tree-file:hover { background: var(--bg-hover); }
          .tree-file-selected { background: var(--bg-elevated) !important; border-left: 2px solid var(--accent-blue); }
          .tree-file-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
          .tree-file-name { flex: 1; color: var(--text-secondary); font-family: var(--font-mono); font-size: 11px; }
          .tree-file-selected .tree-file-name { color: var(--text-primary); }
          .tree-file-size { color: var(--text-muted); font-size: 10px; }
        `}</style>
      </div>
    )
  }

  // Folder node
  return (
    <div>
      {node.name && (
        <div
          className="tree-folder"
          style={{ paddingLeft: `${depth * 14 + 10}px` }}
          onClick={() => setOpen(!open)}
        >
          <span className="tree-folder-arrow">{open ? '▾' : '▸'}</span>
          <span className="tree-folder-icon">📁</span>
          <span className="tree-folder-name">{node.name}</span>
          <style>{`
            .tree-folder {
              display: flex;
              align-items: center;
              gap: 6px;
              padding: 4px 10px;
              cursor: pointer;
              border-bottom: 1px solid #0a0a0a;
            }
            .tree-folder:hover { background: var(--bg-hover); }
            .tree-folder-arrow { color: var(--text-muted); font-size: 9px; }
            .tree-folder-icon { font-size: 11px; }
            .tree-folder-name { color: var(--text-primary); font-weight: 500; font-size: 11px; }
          `}</style>
        </div>
      )}
      {open && node.children && node.children.map((child, i) => (
        <TreeNode
          key={i}
          node={child}
          depth={node.name ? depth + 1 : depth}
          files={files}
          selectedFile={selectedFile}
          onSelectFile={onSelectFile}
        />
      ))}
    </div>
  )
}

function buildTree(files) {
  const root = { name: '', type: 'folder', children: [] }

  for (const file of files) {
    const parts = file.path.split('/')
    let current = root

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      const isFile = i === parts.length - 1

      if (isFile) {
        current.children.push({ name: part, type: 'file', path: file.path })
      } else {
        let folder = current.children.find(c => c.type === 'folder' && c.name === part)
        if (!folder) {
          folder = { name: part, type: 'folder', children: [] }
          current.children.push(folder)
        }
        current = folder
      }
    }
  }

  return root
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes}B`
  return `${(bytes / 1024).toFixed(1)}KB`
}
