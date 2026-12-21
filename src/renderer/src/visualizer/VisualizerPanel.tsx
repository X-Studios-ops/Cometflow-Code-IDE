import { useEffect, useState } from 'react'
import { buildGraph, highlightNeighbours } from '@shared/visualizer'
import type { CodebaseIndex } from '@shared/codebase'

export function VisualizerPanel() {
  const [index, setIndex] = useState<CodebaseIndex | null>(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    void window.cometflow.codebase.start()
    const timer = window.setInterval(() => void window.cometflow.codebase.get().then(setIndex), 500)
    return () => window.clearInterval(timer)
  }, [])

  if (!index || Object.keys(index.files ?? {}).length === 0) {
    return (
      <div className="panel">
        <h2>Visualizer</h2>
        <p>No index yet.</p>
        <button type="button" onClick={() => void window.cometflow.codebase.start()}>Build index</button>
      </div>
    )
  }

  const graph = buildGraph(index)
  const highlight = search ? highlightNeighbours(graph.edges, search) : null

  return (
    <div className="panel" style={{ overflow: 'hidden' }}>
      <h2>Visualizer</h2>
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search file" />
      <svg width="100%" height="420" viewBox="0 0 600 420">
        {graph.edges.map((edge, index) => {
          const fromIndex = graph.nodes.findIndex((node) => node.id === edge.from)
          const toIndex = graph.nodes.findIndex((node) => node.id === edge.to)
          if (fromIndex < 0 || toIndex < 0) return null
          const fromX = 80 + (fromIndex % 4) * 140
          const fromY = 80 + Math.floor(fromIndex / 4) * 100
          const toX = 80 + (toIndex % 4) * 140
          const toY = 80 + Math.floor(toIndex / 4) * 100
          return <line key={index} x1={fromX} y1={fromY} x2={toX} y2={toY} stroke="#888" />
        })}
        {graph.nodes.map((node, index) => {
          const x = 80 + (index % 4) * 140
          const y = 80 + Math.floor(index / 4) * 100
          return <circle key={node.id} cx={x} cy={y} r={8} fill={highlight?.has(node.id) ? '#ff0' : '#4af'} />
        })}
      </svg>
    </div>
  )
}