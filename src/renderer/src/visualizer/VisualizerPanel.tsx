import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Minus, Plus } from 'lucide-react'
import { buildGraph, highlightNeighbours } from '@shared/visualizer'
import type { CodebaseIndex } from '@shared/codebase'
import {
  Button,
  Checkbox,
  EmptyState,
  Notice,
  PanelHeader,
  Select,
  TextInput,
  Toolbar
} from '@renderer/ui'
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function VisualizerPanel() {
  const [index, setIndex] = useState<CodebaseIndex | null>(null)
  const [status, setStatus] = useState<string>('idle')
  const [search, setSearch] = useState('')
  const [onlyConnected, setOnlyConnected] = useState(false)
  const [folderFilter, setFolderFilter] = useState('')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const dragStart = useRef({ x: 0, y: 0, ox: 0, oy: 0 })

  const refresh = useCallback(async () => {
    try {
      const next = await window.cometflow.codebase.get()
      setIndex(next)
    } catch { /* ignore */ }
  }, [])

  const build = useCallback(async () => {
    setStatus('indexing')
    try {
      await window.cometflow.codebase.start()
    } catch {
      setStatus('idle')
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void window.cometflow.codebase
      .status()
      .then((result: { ready: boolean }) => {
        if (cancelled) return
        if (result.ready) {
          setStatus('ready')
          void refresh()
        } else {
          void build()
        }
      })
      .catch(() => undefined)
    void refresh()
    return () => {
      cancelled = true
    }
  }, [build, refresh])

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

  useEffect(() => {
    if (!container) return
    const update = () => setSize({ width: container.clientWidth, height: container.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(container)
    return () => observer.disconnect()
  }, [container])

  const graph = useMemo(() => (index ? buildGraph(index) : null), [index])
  const folderOptions = useMemo(() => graph ? Array.from(new Set(graph.nodes.map((node) => node.folder))) : [], [graph])
  const highlight = graph && search ? highlightNeighbours(graph.edges, search) : null
  const nodes = useMemo(() => graph ? graph.nodes.filter((node) => {
    if (onlyConnected && node.connections <= 1) return false
    if (folderFilter && node.folder !== folderFilter) return false
    return true
  }) : [], [graph, folderFilter, onlyConnected])


  const positions = useMemo(
    () => new Map(nodes.map((node, index) => [node.id, { x: 60 + index * 220, y: 60 + (index % 2) * 120 }])),
    [nodes]
  )

  const bounds = useMemo(() => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const node of nodes) {
      const pos = positions.get(node.id)
      if (!pos) continue
      minX = Math.min(minX, pos.x)
      minY = Math.min(minY, pos.y)
      maxX = Math.max(maxX, pos.x + nodeWidth(node.id))
      maxY = Math.max(maxY, pos.y + NODE_H)
    }
    return { minX, minY, maxX, maxY }
  }, [nodes, positions])

  if (!index || Object.keys(index.files ?? {}).length === 0) {
    return (
      <div className="ds-panel visualizer panel">
        <PanelHeader title="Visualizer" subtitle="Project dependency graph." />
        <EmptyState
          icon={<Maximize2 size={20} />}
          title="No index yet"
          hint="Build the codebase index to draw the dependency graph."
          actionLabel={status === 'indexing' ? undefined : 'Build index'}
          onAction={status === 'indexing' ? undefined : () => void build()}
        />
        {status === 'indexing' && <Notice tone="info">Indexing... The graph appears when the index is ready.</Notice>}
      </div>
    )
  }

  const hasNodes = nodes.length > 0
  const pad = 32
  const viewW = size.width || 800
  const viewH = size.height || 480
  const boundsW = hasNodes ? bounds.maxX - bounds.minX : 1
  const boundsH = hasNodes ? bounds.maxY - bounds.minY : 1
  const fitScale = hasNodes
    ? clamp(Math.min((viewW - pad * 2) / boundsW, (viewH - pad * 2) / boundsH), 0.15, 2)
    : 1
  const effectiveScale = fitScale * zoom
  const offsetX = pan.x + (viewW - boundsW * effectiveScale) / 2 - (hasNodes ? bounds.minX : 0) * effectiveScale
  const offsetY = pan.y + (viewH - boundsH * effectiveScale) / 2 - (hasNodes ? bounds.minY : 0) * effectiveScale

  const zoomBy = (factor: number) => setZoom((value) => clamp(value * factor, 0.25, 4))
  const resetView = () => { setZoom(1); setPan({ x: 0, y: 0 }) }

  return (
    <div className="ds-panel visualizer panel">
      <PanelHeader
        title="Visualizer"
        subtitle="Project dependency graph. Scroll to zoom, drag to pan."
        actions={<Button size="sm" variant="secondary" onClick={resetView}>Fit view</Button>}
      />

      <Toolbar>
        <TextInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search file" aria-label="Search file" />
        <Select
          value={folderFilter}
          onChange={(event) => setFolderFilter(event.target.value)}
          aria-label="Folder filter"
          options={[{ value: '', label: 'All folders' }, ...folderOptions.map((folder) => ({ value: folder, label: folder }))]}
        />
        <Checkbox label="Only connected" checked={onlyConnected} onChange={(event) => setOnlyConnected(event.target.checked)} />
        <Button size="sm" variant="secondary" onClick={() => zoomBy(1.2)} aria-label="Zoom in"><Plus size={14} /> Zoom in</Button>
        <Button size="sm" variant="secondary" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out"><Minus size={14} /> Zoom out</Button>
      </Toolbar>

      <div className="visualizer__legend">
        {folderOptions.map((folder) => (
          <span key={folder} className="visualizer__legend-item">
            <span className="visualizer__legend-swatch" style={{ background: colorForFolder(folder) }} />
            {folder}
          </span>
        ))}
        <span className="visualizer__zoom">{Math.round(zoom * 100)}%</span>
      </div>

      {!hasNodes && <Notice tone="info">No files match the current search or filters.</Notice>}

      <div className="visualizer__canvas" ref={setContainer}>
        <svg
          className="visualizer__svg"
          viewBox={`0 0 ${viewW} ${viewH}`}
          preserveAspectRatio="xMidYMid meet"
          onWheel={(event) => {
            event.preventDefault()
            zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1)
          }}
          onMouseDown={(event) => {
            if (event.button !== 0) return
            setDragging(true)
            dragStart.current = { x: event.clientX, y: event.clientY, ox: pan.x, oy: pan.y }
          }}
          onMouseMove={(event) => {
            if (!dragging) return
            setPan({
              x: dragStart.current.ox + event.clientX - dragStart.current.x,
              y: dragStart.current.oy + event.clientY - dragStart.current.y
            })
          }}
          onMouseUp={() => setDragging(false)}
          onMouseLeave={() => setDragging(false)}
        >
          <defs>
            <marker id="vis-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#334155" />
            </marker>
          </defs>
          <g transform={`translate(${offsetX},${offsetY}) scale(${effectiveScale})`}>
            {graph!.edges.map((edge, index) => {
              const from = positions.get(edge.from)
              const to = positions.get(edge.to)
              if (!from || !to) return null
              const dim = highlight && !(highlight.has(edge.from) && highlight.has(edge.to))
              const fx = from.x + nodeWidth(edge.from)
              const fy = from.y + NODE_H / 2
              const tx = to.x
              const ty = to.y + NODE_H / 2
              return <line key={index} x1={fx} y1={fy} x2={tx} y2={ty} stroke="#334155" strokeWidth={2.5} opacity={dim ? 0.2 : 0.9} markerEnd="url(#vis-arrow)" />
            })}
            {nodes.map((node) => {
              const pos = positions.get(node.id)
              if (!pos) return null
              const dim = highlight && !highlight.has(node.id)
              const w = nodeWidth(node.id)
              const full = labelFor(node.id)
              const shown = truncateLabel(full)
              return (
                <g
                  key={node.id}
                  transform={`translate(${pos.x},${pos.y})`}
                  opacity={dim ? 0.25 : 1}
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={() => void window.cometflow.project.readFile(node.id)}
                  style={{ cursor: 'pointer' }}
                >
                  <title>{full}</title>
                  <rect width={w} height={NODE_H} rx={8} fill={colorForFolder(node.folder)} />
                  <text x={w / 2} y={NODE_H / 2 + 4} fontSize={12} textAnchor="middle" fill="#ffffff">{shown}</text>
                </g>
              )
            })}
          </g>
        </svg>
        {hasNodes && (
          <div className="visualizer__hint" aria-hidden="true">Scroll to zoom · Drag to pan</div>
        )}
      </div>
    </div>
  )
}
