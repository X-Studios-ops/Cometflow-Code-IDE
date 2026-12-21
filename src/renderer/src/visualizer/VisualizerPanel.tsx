import { useCallback, useEffect, useRef, useState } from 'react'
import { buildGraph, highlightNeighbours } from '@shared/visualizer'
import type { CodebaseIndex } from '@shared/codebase'
import './visualizer.css'

const folderColors = ['#4f46e5', '#059669', '#dc2626', '#d97706', '#7c3aed', '#0891b2']

function colorForFolder(folder: string): string {
  let hash = 0
  for (let i = 0; i < folder.length; i += 1) hash = (hash * 31 + folder.charCodeAt(i)) >>> 0
  return folderColors[hash % folderColors.length]!
}

const NODE_H = 32

function labelFor(id: string): string {
  return id.split('/').pop() ?? id
}

function truncateLabel(label: string): string {
  return label.length > 24 ? `${label.slice(0, 24)}…` : label
}

function nodeWidth(id: string): number {
  return Math.max(70, truncateLabel(labelFor(id)).length * 7 + 24)
}

export function VisualizerPanel() {
  const [index, setIndex] = useState<CodebaseIndex | null>(null)
  const [status, setStatus] = useState<string>('idle')
  const [search, setSearch] = useState('')
  const [onlyConnected, setOnlyConnected] = useState(false)
  const [folderFilter, setFolderFilter] = useState('')
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const dragStart = useRef({ x: 0, y: 0, ox: 0, oy: 0 })

  const refresh = useCallback(async () => {
    try {
      const next = await window.cometflow.codebase.get()
      setIndex(next)
    } catch { /* ignore */ }
  }, [])

  const build = useCallback(async () => {
    setStatus('indexing')
    try { await window.cometflow.codebase.start() } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    void window.cometflow.codebase.status().then((result: { ready: boolean }) => setStatus(result.ready ? 'ready' : 'indexing')).catch(() => undefined)
    void refresh()
  }, [refresh])

  useEffect(() => {
    if (status !== 'indexing') return
    const timer = window.setInterval(() => {
      void window.cometflow.codebase.status().then((result: { ready: boolean }) => {
        setStatus(result.ready ? 'ready' : 'indexing')
        if (result.ready) void refresh()
      }).catch(() => undefined)
    }, 500)
    return () => window.clearInterval(timer)
  }, [status, refresh])

  if (!index || Object.keys(index.files ?? {}).length === 0) {
    return (
      <div className="panel visualizer">
        <header className="visualizer__head">
          <div>
            <h2 className="visualizer__title">Visualizer</h2>
            <p className="visualizer__sub">Project dependency graph.</p>
          </div>
        </header>
        <p className="visualizer__empty">No index yet.</p>
        <button type="button" className="btn btn--primary btn--small" onClick={() => void build()}>Build index</button>
        {status === 'indexing' && <p className="visualizer__status">Indexing... {status}</p>}
      </div>
    )
  }

  const graph = buildGraph(index)
  const highlight = search ? highlightNeighbours(graph.edges, search) : null
  const folders = Array.from(new Set(graph.nodes.map((node) => node.folder)))
  const nodes = graph.nodes.filter((node) => {
    if (onlyConnected && node.connections <= 1) return false
    if (folderFilter && node.folder !== folderFilter) return false
    return true
  })

  const positions = new Map(nodes.map((node, index) => [node.id, { x: 60 + index * 220, y: 60 + (index % 2) * 120 }]))

  // fit-to-bounds viewBox
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const node of nodes) {
    const pos = positions.get(node.id)
    if (!pos) continue
    const w = nodeWidth(node.id)
    minX = Math.min(minX, pos.x)
    minY = Math.min(minY, pos.y)
    maxX = Math.max(maxX, pos.x + w)
    maxY = Math.max(maxY, pos.y + NODE_H)
  }
  const pad = 24
  const vb = nodes.length === 0
    ? '0 0 100 100'
    : `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`

  return (
    <div className="panel visualizer">
      <header className="visualizer__head">
        <div>
          <h2 className="visualizer__title">Visualizer</h2>
          <p className="visualizer__sub">Project dependency graph.</p>
        </div>
      </header>

      <div className="visualizer__controls">
        <input className="visualizer__input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search file" />
        <select className="visualizer__select" value={folderFilter} onChange={(e) => setFolderFilter(e.target.value)}>
          <option value="">All folders</option>
          {folders.map((folder) => <option key={folder} value={folder}>{folder}</option>)}
        </select>
        <label className="visualizer__toggle"><input type="checkbox" checked={onlyConnected} onChange={(e) => setOnlyConnected(e.target.checked)} /> Only connected</label>
        <button type="button" className="btn btn--small" onClick={() => setScale((value) => Math.min(3, value + 0.2))}>Zoom in</button>
        <button type="button" className="btn btn--small" onClick={() => setScale((value) => Math.max(0.4, value - 0.2))}>Zoom out</button>
      </div>

      <div className="visualizer__legend">
        {folders.map((folder) => (
          <span key={folder} className="visualizer__legend-item">
            <span className="visualizer__legend-swatch" style={{ background: colorForFolder(folder) }} />
            {folder}
          </span>
        ))}
      </div>

      <div className="visualizer__canvas">
        <svg
          className="visualizer__svg"
          viewBox={vb}
          onWheel={(event) => { event.preventDefault(); setScale((value) => Math.max(0.4, Math.min(3, value - event.deltaY / 1000))) }}
          onMouseDown={(event) => { setDragging(true); dragStart.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y } }}
          onMouseMove={(event) => { if (!dragging) return; setOffset({ x: dragStart.current.ox + event.clientX - dragStart.current.x, y: dragStart.current.oy + event.clientY - dragStart.current.y }) }}
          onMouseUp={() => setDragging(false)}
          onMouseLeave={() => setDragging(false)}
        >
          <defs>
            <marker id="vis-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569" />
            </marker>
          </defs>
          <g transform={`translate(${offset.x},${offset.y}) scale(${scale})`}>
            {graph.edges.map((edge, index) => {
              const fromNode = nodes.find((n) => n.id === edge.from)
              const toNode = nodes.find((n) => n.id === edge.to)
              const from = positions.get(edge.from)
              const to = positions.get(edge.to)
              if (!from || !to || !fromNode || !toNode) return null
              const dim = highlight && !(highlight.has(edge.from) && highlight.has(edge.to))
              const fx = from.x + nodeWidth(edge.from) / 2
              const fy = from.y + NODE_H / 2
              const tx = to.x + nodeWidth(edge.to) / 2
              const ty = to.y + NODE_H / 2
              return <line key={index} x1={fx} y1={fy} x2={tx} y2={ty} stroke="#475569" strokeWidth={2.5} opacity={dim ? 0.2 : 0.9} markerEnd="url(#vis-arrow)" />
            })}
            {nodes.map((node) => {
              const pos = positions.get(node.id)
              if (!pos) return null
              const dim = highlight && !highlight.has(node.id)
              const w = nodeWidth(node.id)
              const full = labelFor(node.id)
              const shown = truncateLabel(full)
              return (
                <g key={node.id} transform={`translate(${pos.x},${pos.y})`} opacity={dim ? 0.25 : 1} onClick={() => void window.cometflow.project.readFile(node.id)} style={{ cursor: 'pointer' }}>
                  <title>{full}</title>
                  <rect width={w} height={NODE_H} rx={8} fill={colorForFolder(node.folder)} />
                  <text x={w / 2} y={NODE_H / 2 + 4} fontSize={12} textAnchor="middle" fill="#ffffff">{shown}</text>
                </g>
              )
            })}
          </g>
        </svg>
      </div>
    </div>
  )
}