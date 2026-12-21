import { useRef, useState } from 'react'
import { hasCycle, resolveOrder } from '@shared/workflow-graph'
import { validateWorkflow } from '@shared/workflows'
import './workflow.css'

interface CanvasStep { id: string; x: number; y: number }
interface CanvasEdge { from: string; to: string }

export function WorkflowPanel({ folderPath }: { folderPath: string | null }) {
  const [steps, setSteps] = useState<CanvasStep[]>([{ id: 'step-1', x: 60, y: 60 }])
  const [edges, setEdges] = useState<CanvasEdge[]>([])
  const [connecting, setConnecting] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const dragging = useRef<string | null>(null)

  const addStep = () => {
    const next = steps.length + 1
    setSteps((items) => [...items, { id: `step-${next}`, x: 60 + (next - 1) * 30, y: 60 + (next - 1) * 30 }])
  }

  const save = async () => {
    if (!folderPath) return
    const workflow = { name: 'canvas', steps: steps.map((step) => ({ id: step.id, kind: 'shell' as const, command: 'echo' })) }
    const error = validateWorkflow(workflow)
    if (error) { setMessage(error); return }
    if (hasCycle(steps, edges)) { setMessage('Cycle detected.'); return }
    await window.cometflow.project.writeFile('.cometflow/workflows/canvas.json', JSON.stringify({ steps, edges }, null, 2))
    setMessage('Saved.')
  }

  const run = async () => {
    const order = resolveOrder(steps, edges)
    if (!order) { setMessage('Cycle detected.'); return }
    setMessage(`Run order: ${order.join(', ')}`)
  }

  return (
    <div className="panel workflow-panel">
      <header className="workflow-panel__head">
        <div>
          <h2 className="workflow-panel__title">Workflow canvas</h2>
          <p className="workflow-panel__sub">Drag steps, connect them, then save or run.</p>
        </div>
        <div className="workflow-panel__actions">
          <button type="button" className="btn btn--small" onClick={addStep}>Add step</button>
          <button type="button" className="btn btn--small" onClick={() => void save()}>Save</button>
          <button type="button" className="btn btn--primary btn--small" onClick={() => void run()}>Run</button>
        </div>
      </header>

      {steps.length === 0 ? (
        <div className="workflow-panel__empty">
          <p>No steps yet.</p>
          <button type="button" className="btn btn--primary btn--small" onClick={addStep}>Add step</button>
        </div>
      ) : (
        <div className="workflow-panel__canvas">
          <svg
            className="workflow-panel__svg"
            viewBox="0 0 800 400"
            preserveAspectRatio="xMidYMid meet"
            onMouseMove={(event) => {
              if (!dragging.current) return
              const rect = (event.currentTarget as SVGSVGElement).getBoundingClientRect()
              const x = event.clientX - rect.left
              const y = event.clientY - rect.top
              setSteps((items) => items.map((step) => step.id === dragging.current ? { ...step, x, y } : step))
            }}
            onMouseUp={() => { dragging.current = null }}
            onMouseLeave={() => { dragging.current = null }}
          >
            {edges.map((edge, index) => {
              const from = steps.find((s) => s.id === edge.from)
              const to = steps.find((s) => s.id === edge.to)
              if (!from || !to) return null
              return (
                <line
                  key={index}
                  x1={from.x + 40}
                  y1={from.y + 15}
                  x2={to.x}
                  y2={to.y + 15}
                  stroke="var(--line-strong, #c6d0d9)"
                  strokeWidth={2}
                  onClick={() => setEdges((items) => items.filter((e) => e !== edge))}
                />
              )
            })}
            {steps.map((step) => (
              <g
                key={step.id}
                transform={`translate(${step.x},${step.y})`}
                onMouseDown={() => { dragging.current = step.id }}
                style={{ cursor: 'grab' }}
              >
                <rect width={80} height={30} rx={6} fill="var(--surface-2, #eef2f6)" stroke="var(--line-strong, #c6d0d9)" strokeWidth={1.5} />
                <text x={10} y={20} fontSize={12} fill="var(--ink, #17212b)">{step.id}</text>
                <circle
                  cx={80}
                  cy={15}
                  r={6}
                  fill="var(--accent, #ff5a2a)"
                  onMouseDown={(event) => { event.stopPropagation(); setConnecting(step.id) }}
                  onMouseUp={(event) => { event.stopPropagation(); if (connecting && connecting !== step.id) setEdges((items) => [...items, { from: connecting, to: step.id }]); setConnecting(null) }}
                  style={{ cursor: 'crosshair' }}
                />
              </g>
            ))}
          </svg>
        </div>
      )}

      {message && <p className="workflow-panel__message">{message}</p>}
    </div>
  )
}
