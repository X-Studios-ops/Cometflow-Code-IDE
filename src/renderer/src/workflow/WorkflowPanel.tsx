import { useRef, useState } from 'react'
import { hasCycle, resolveOrder } from '@shared/workflow-graph'
import { validateWorkflow } from '@shared/workflows'

interface CanvasStep { id: string; x: number; y: number }
interface CanvasEdge { from: string; to: string }

export function WorkflowPanel({ folderPath }: { folderPath: string | null }) {
  const [steps, setSteps] = useState<CanvasStep[]>([{ id: 'step-1', x: 40, y: 40 }])
  const [edges, setEdges] = useState<CanvasEdge[]>([])
  const [connecting, setConnecting] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const dragging = useRef<string | null>(null)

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
    <div className="panel">
      <h2>Workflow canvas</h2>
      <svg width="400" height="300" style={{ border: '1px solid #ccc' }}
        onMouseMove={(event) => {
          if (!dragging.current) return
          setSteps((items) => items.map((step) => step.id === dragging.current ? { ...step, x: event.nativeEvent.offsetX, y: event.nativeEvent.offsetY } : step))
        }}
        onMouseUp={() => { dragging.current = null }}
      >
        {edges.map((edge, index) => (
          <line key={index} x1={steps.find((s) => s.id === edge.from)?.x ?? 0} y1={steps.find((s) => s.id === edge.from)?.y ?? 0} x2={steps.find((s) => s.id === edge.to)?.x ?? 0} y2={steps.find((s) => s.id === edge.to)?.y ?? 0} stroke="black" onClick={() => setEdges((items) => items.filter((e) => e !== edge))} />
        ))}
        {steps.map((step) => (
          <g key={step.id} transform={`translate(${step.x},${step.y})`} onMouseDown={() => { dragging.current = step.id }}>
            <rect width="80" height="30" fill="white" stroke="black" />
            <text x="10" y="20">{step.id}</text>
            <circle cx="80" cy="15" r="5" fill="blue" onMouseDown={(event) => { event.stopPropagation(); setConnecting(step.id) }} onMouseUp={() => { if (connecting && connecting !== step.id) setEdges((items) => [...items, { from: connecting, to: step.id }]); setConnecting(null) }} />
          </g>
        ))}
      </svg>
      <button type="button" onClick={() => void save()}>Save</button>
      <button type="button" onClick={() => void run()}>Run</button>
      {message && <p>{message}</p>}
    </div>
  )
}