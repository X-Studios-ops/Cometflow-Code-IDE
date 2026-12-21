import { useRef, useState } from 'react'
import { hasCycle, resolveOrder } from '@shared/workflow-graph'
import { validateWorkflow } from '@shared/workflows'
import type { WorkflowStepKind } from '@shared/workflows'
import './workflow.css'

interface CanvasStep { id: string; x: number; y: number; kind: WorkflowStepKind; summary: string }
interface CanvasEdge { from: string; to: string }

const KIND_LABEL: Record<WorkflowStepKind, string> = {
  task: 'Run task',
  shell: 'Shell',
  'git-commit': 'Git commit',
  'git-push': 'Git push',
  deploy: 'Deploy',
  test: 'Test run',
}

function stepLabel(step: CanvasStep): string {
  return `${KIND_LABEL[step.kind]}: ${step.summary}`
}

function boxWidth(step: CanvasStep): number {
  return Math.max(140, stepLabel(step).length * 7 + 24)
}

const BOX_H = 40

const INITIAL_STEPS: CanvasStep[] = [
  { id: 'step-1', x: 60, y: 60, kind: 'task', summary: 'Build' },
  { id: 'step-2', x: 260, y: 60, kind: 'test', summary: 'npm test' },
  { id: 'step-3', x: 460, y: 60, kind: 'git-commit', summary: 'Batch 47' },
]
const INITIAL_EDGES: CanvasEdge[] = [
  { from: 'step-1', to: 'step-2' },
  { from: 'step-2', to: 'step-3' },
]

export function WorkflowPanel({ folderPath }: { folderPath: string | null }) {
  const [steps, setSteps] = useState<CanvasStep[]>(INITIAL_STEPS)
  const [edges, setEdges] = useState<CanvasEdge[]>(INITIAL_EDGES)
  const [connecting, setConnecting] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const dragging = useRef<string | null>(null)

  const addStep = () => {
    setSteps((prev) => {
      const count = prev.length
      const col = count % 4
      const row = Math.floor(count / 4)
      return [...prev, { id: `step-${count + 1}`, x: 60 + col * 200, y: 60 + row * 120, kind: 'task', summary: 'New step' }]
    })
  }

  const clear = () => {
    setSteps([])
    setEdges([])
    setMessage('Cleared.')
  }

  const deleteStep = (id: string) => {
    setSteps((prev) => prev.filter((s) => s.id !== id))
    setEdges((prev) => prev.filter((e) => e.from !== id && e.to !== id))
  }

  const save = async () => {
    if (!folderPath) return
    const workflow = { name: 'canvas', steps: steps.map((step) => ({ id: step.id, kind: step.kind })) }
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

  // canvas size
  let canvasW = 800
  let canvasH = 400
  for (const step of steps) {
    canvasW = Math.max(canvasW, step.x + boxWidth(step) + 60)
    canvasH = Math.max(canvasH, step.y + BOX_H + 60)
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
          <button type="button" className="btn btn--small" onClick={clear}>Clear</button>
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
            width={canvasW}
            height={canvasH}
            viewBox={`0 0 ${canvasW} ${canvasH}`}
            style={{ width: canvasW, height: canvasH }}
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
            <defs>
              <marker id="wf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
              </marker>
            </defs>
            {edges.map((edge, index) => {
              const from = steps.find((s) => s.id === edge.from)
              const to = steps.find((s) => s.id === edge.to)
              if (!from || !to) return null
              const fw = boxWidth(from)
              return (
                <line
                  key={index}
                  x1={from.x + fw}
                  y1={from.y + BOX_H / 2}
                  x2={to.x}
                  y2={to.y + BOX_H / 2}
                  stroke="#64748b"
                  strokeWidth={2}
                  opacity={0.9}
                  markerEnd="url(#wf-arrow)"
                  onClick={() => setEdges((items) => items.filter((e) => e !== edge))}
                />
              )
            })}
            {steps.map((step) => {
              const w = boxWidth(step)
              const label = stepLabel(step)
              return (
                <g
                  key={step.id}
                  transform={`translate(${step.x},${step.y})`}
                  onMouseDown={() => { dragging.current = step.id }}
                  style={{ cursor: 'grab' }}
                >
                  <rect width={w} height={BOX_H} rx={8} fill="var(--surface-2, #eef2f6)" stroke="var(--line-strong, #c6d0d9)" strokeWidth={1.5} />
                  <text x={12} y={BOX_H / 2 + 4} fontSize={12} fill="var(--ink, #17212b)">{label}</text>
                  <g
                    transform={`translate(${w - 26}, 8)`}
                    onClick={(event) => { event.stopPropagation(); deleteStep(step.id) }}
                    onMouseDown={(event) => event.stopPropagation()}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect width={24} height={24} rx={4} fill="#ef4444" opacity={0.15} />
                    <text x={12} y={17} fontSize={14} textAnchor="middle" fill="#ef4444">×</text>
                  </g>
                  <circle
                    cx={w}
                    cy={BOX_H / 2}
                    r={6}
                    fill="var(--accent, #ff5a2a)"
                    onMouseDown={(event) => { event.stopPropagation(); setConnecting(step.id) }}
                    onMouseUp={(event) => { event.stopPropagation(); if (connecting && connecting !== step.id) setEdges((items) => [...items, { from: connecting, to: step.id }]); setConnecting(null) }}
                    style={{ cursor: 'crosshair' }}
                  />
                </g>
              )
            })}
          </svg>
        </div>
      )}

      {message && <p className="workflow-panel__message">{message}</p>}
    </div>
  )
}