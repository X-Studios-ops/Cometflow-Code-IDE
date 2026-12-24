import { useCallback, useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import type { AICodingTaskType } from '@shared/contracts'
import type { ApplyPreview } from '@shared/code-apply'
import { extractFencedCode, replaceSelection } from '@shared/ai-coding'
import {
  Button,
  Checkbox,
  EmptyState,
  Notice,
  PanelHeader,
  Select,
  Spinner,
  TextArea,
  Toolbar
} from '@renderer/ui'
import './ai-coding.css'

const TASKS: { value: AICodingTaskType; label: string }[] = [
  { value: 'explain', label: 'Explain code' },
  { value: 'fix', label: 'Fix code' },
  { value: 'refactor', label: 'Refactor code' },
  { value: 'generate-from-comment', label: 'Generate from comment' },
  { value: 'generate-docs', label: 'Generate docs' },
  { value: 'suggest-imports', label: 'Suggest imports' },
  { value: 'explain-diagnostic', label: 'Explain diagnostic' }
]

interface Props {
  folderPath: string | null
  openFilePath: string | null
}

interface PreviewState {
  path: string
  oldContent: string
  newContent: string
  preview: ApplyPreview
}

export function AICodingPanel({ folderPath, openFilePath }: Props) {
  const [task, setTask] = useState<AICodingTaskType>('explain')
  const [selection, setSelection] = useState('')
  const [diagnostic, setDiagnostic] = useState('')
  const [model, setModel] = useState<string | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [useEverywhere, setUseEverywhere] = useState(false)
  const [output, setOutput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [requestId, setRequestId] = useState<string | null>(null)
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const [backup, setBackup] = useState<{ path: string; content: string } | null>(null)
  const [status, setStatus] = useState('')

  useEffect(() => {
    void window.cometflow.models.detect().then((result) => {
      setModels(result.models.map((item) => item.name))
    }).catch(() => setModels([]))
    void window.cometflow.settings.get().then((settings) => {
      setModel(settings.selectedModel)
    })
    if (folderPath) {
      const key = `cometflow:modelProfile:${folderPath}`
      const stored = localStorage.getItem(key)
      if (stored) {
        try {
          const profile = JSON.parse(stored) as { chatModel?: string | null }
          if (profile.chatModel) setModel(profile.chatModel)
        } catch {
          // Ignore bad profile data.
        }
      }
    }
  }, [folderPath])

  const run = useCallback(async () => {
    if (!model) {
      setOutput('Select a model first.')
      return
    }
    const id = crypto.randomUUID()
    setRequestId(id)
    setOutput('')
    setStreaming(true)
    setPreview(null)
    const off = window.cometflow.aiCoding.onEvent((event) => {
      if (event.requestId !== id) return
      if (event.type === 'delta') setOutput((value) => value + event.content)
      if (event.type === 'done' || event.type === 'error') {
        if (event.type === 'error') setOutput((value) => value + '\n\n' + event.message)
        setStreaming(false)
        off()
      }
    })
    try {
      await window.cometflow.aiCoding.run({
        requestId: id,
        task,
        model,
        filePath: openFilePath,
        selection,
        diagnostic: diagnostic || null,
        context: null
      })
      if (folderPath) {
        const key = `cometflow:modelProfile:${folderPath}`
        const profile = { chatModel: model, taskModels: { autocomplete: null, explain: null, agent: null } }
        localStorage.setItem(key, JSON.stringify(profile))
      }
      if (useEverywhere) {
        const settings = await window.cometflow.settings.get()
        await window.cometflow.settings.save({ ...settings, selectedModel: model })
      }
    } catch (error) {
      setOutput(String(error))
      setStreaming(false)
      off()
    }
  }, [task, selection, diagnostic, openFilePath, model, folderPath, useEverywhere])

  const buildPreview = useCallback(async () => {
    if (!openFilePath) return
    const code = extractFencedCode(output || '')
    if (!code) return
    if (task === 'explain' || task === 'explain-diagnostic') return
    try {
      const file = await window.cometflow.project.readFile(openFilePath)
      let newContent = file.content
      if (task === 'suggest-imports') {
        newContent = `${code}\n${file.content}`
      } else {
        newContent = replaceSelection(file.content, selection, code)
      }
      if (newContent === file.content) return
      const previewResult = await window.cometflow.project.previewWrite(openFilePath, newContent)
      setPreview({ path: openFilePath, oldContent: file.content, newContent, preview: previewResult })
    } catch (error) {
      setStatus(String(error))
    }
  }, [openFilePath, output, task, selection])

  useEffect(() => {
    if (!streaming && output && !preview) {
      void buildPreview()
    }
  }, [streaming, output, preview, buildPreview])

  const cancel = useCallback(() => {
    if (requestId) void window.cometflow.aiCoding.cancel(requestId)
  }, [requestId])

  const applyPreview = useCallback(async () => {
    if (!preview) return
    try {
      const original = await window.cometflow.project.readFile(preview.path)
      setBackup({ path: preview.path, content: original.content })
      await window.cometflow.project.applyWrite(preview.path, preview.newContent)
      setStatus(`Applied ${preview.path}`)
      setPreview(null)
    } catch (error) {
      setStatus(String(error))
    }
  }, [preview])

  const rejectPreview = useCallback(() => {
    setPreview(null)
    setStatus('Rejected.')
  }, [])

  const undo = useCallback(async () => {
    if (!backup) return
    try {
      await window.cometflow.project.applyWrite(backup.path, backup.content)
      setStatus(`Restored ${backup.path}`)
      setBackup(null)
    } catch (error) {
      setStatus(String(error))
    }
  }, [backup])

  const copyOutput = useCallback(() => {
    void window.cometflow.clipboard.writeText(output)
  }, [output])

  const isError = status.toLowerCase().includes('error') || output.toLowerCase().startsWith('error')

  return (
    <div className="ds-panel">
      <PanelHeader title="AI coding" subtitle="Run a task on the current selection with your local model." />
      <div className="ds-field">
        <label className="ds-field__label">Task</label>
        <Select value={task} onChange={(event) => setTask(event.target.value as AICodingTaskType)}>
          {TASKS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </Select>
      </div>
      <div className="ds-field">
        <label className="ds-field__label">Model</label>
        <Select value={model ?? ''} onChange={(event) => setModel(event.target.value || null)}>
          <option value="">Select model</option>
          {models.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
      </div>
      <Checkbox label="Use everywhere" checked={useEverywhere} onChange={(event) => setUseEverywhere(event.target.checked)} />
      <TextArea label="Selection" value={selection} onChange={(event) => setSelection(event.target.value)} rows={8} />
      {task === 'explain-diagnostic' && (
        <TextArea label="Diagnostic" value={diagnostic} onChange={(event) => setDiagnostic(event.target.value)} rows={3} />
      )}
      <Toolbar>
        <Button onClick={() => void run()} disabled={streaming} loading={streaming}>
          Run
        </Button>
        <Button variant="secondary" onClick={cancel} disabled={!streaming}>
          Cancel
        </Button>
        {backup && (
          <Button variant="ghost" onClick={() => void undo()}>
            Undo
          </Button>
        )}
      </Toolbar>
      {isError && <Notice tone="error">{status || 'Something went wrong.'}</Notice>}
      {status && !isError && <Notice tone="ok">{status}</Notice>}
      {!output && !streaming && (
        <EmptyState
          title="No run yet"
          hint="Pick a task and a model, then press Run to see the result here."
        />
      )}
      {(output || streaming) && (
        <div className="ds-card">
          <Toolbar>
            <span className="ds-field__label">Result</span>
            <Button variant="ghost" size="sm" onClick={copyOutput} disabled={!output}>
              <Copy size={14} /> Copy
            </Button>
          </Toolbar>
          <pre className="ds-textarea--mono" style={{ margin: 0, whiteSpace: 'pre-wrap', minHeight: 96 }}>
            {output}
            {streaming && <Spinner />}
          </pre>
        </div>
      )}
      {preview && (
        <div className="ds-card">
          <PanelHeader title={`Preview: ${preview.path}`} subtitle={`+${preview.preview.additions} -${preview.preview.deletions}`} />
          <pre className="ds-textarea--mono" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{preview.preview.diff}</pre>
          <Toolbar>
            <Button onClick={() => void applyPreview()}>Apply</Button>
            <Button variant="secondary" onClick={rejectPreview}>Reject</Button>
          </Toolbar>
        </div>
      )}
    </div>
  )
}
