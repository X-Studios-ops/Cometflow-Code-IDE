import { useEffect, useState } from 'react'
import { buildGraph, highlightNeighbours } from '@shared/visualizer'
import type { CodebaseIndex } from '@shared/codebase'

export function VisualizerPanel() {
  const [index, setIndex] = useState<CodebaseIndex | null>(null)
  const [search, setSearch] = useState('')
  const [onlyConnected, setOnlyConnected] = useState(false)
  const [folderFilter, setFolderFilter] = useState('')

  useEffect(() => {
    void window.cometflow.codebase.start()
    const timer = window.setInterval(() => void window.cometflow.codebase.get().then(setIndex), 1000)
    return () => window.clearInterval(timer)
  }, [])

  if (!index) return <div className="panel"><p>Indexing...</p></div>
  const graph = buildGraph(index)
  const highlight = search ? highlightNeighbours(graph.edges, search) : null
  const folders = Array.from(new Set(graph.nodes.map((node) => node.folder)))
  const nodes = graph.nodes.filter((node) => {
    if (onlyConnected && node.connections <= 1) return false
    if (folderFilter && node.folder !== folderFilter) return false
    return true
  })

  return (
    <div className="panel">
      <h2>Visualizer</h2>
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search file" />
      <label><input type="checkbox" checked={onlyConnected} onChange={(e) => setOnlyConnected(e.target.checked)} /> Only connected</label>
      <select value={folderFilter} onChange={(e) => setFolderFilter(e.target.value)}>
        <option value="">All folders</option>
        {folders.map((folder) => <option key={folder} value={folder}>{folder}</option>)}
      </select>
      <svg width="100%" height="400">
        {graph.edges.map((edge, index) => {
          const from = nodes.find((node) => node.id === edge.from)
          const to = nodes.find((node) => node.id === edge.to)
          if (!from || !to) return null
          return <line key={index} x1={50} y1={50} x2={100} y2={100} stroke="#888" />
        })}
        {nodes.map((node, index) => (
          <circle key={node.id} cx={50 + index * 20} cy={50 + index * 20} r={6} fill={highlight?.has(node.id) ? '#ff0' : '#4af'} onClick={() => void window.cometflow.project.readFile(node.id)} />
        ))}
      </svg>
    </div>
  )
}