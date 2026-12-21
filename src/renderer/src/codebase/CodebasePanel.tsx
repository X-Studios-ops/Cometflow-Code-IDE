import { useEffect, useState } from 'react'
import type { CodebaseIndex } from '@shared/codebase'
import { findCycles, findUnusedExports, architectureOutline, resolveImportPath } from '@shared/codebase'
import './codebase.css'

export function CodebasePanel({ openFilePath }: { openFilePath: string | null }) {
  const [index, setIndex] = useState<CodebaseIndex | null>(null)
  const [status, setStatus] = useState({ indexed: 0, total: 0, ready: false })
  const [question, setQuestion] = useState('')
  const [ranked, setRanked] = useState<string[]>([])
  const [answer, setAnswer] = useState('')

  useEffect(() => {
    void window.cometflow.codebase.start()
    const timer = window.setInterval(() => {
      void window.cometflow.codebase.status().then(setStatus)
      void window.cometflow.codebase.get().then(setIndex)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  const cycles = index ? findCycles(buildGraph(index)) : []
  const unused = index ? findUnusedExports(index) : []
  const outline = index ? architectureOutline(index) : []

  const runSearch = async () => {
    const files = await window.cometflow.codebase.search(question)
    setRanked(files)
  }

  const runQa = async () => {
    const files = ranked.length > 0 ? ranked : await window.cometflow.codebase.search(question)
    setRanked(files)
    const model = (await window.cometflow.settings.get()).selectedModel
    if (!model) {
      setAnswer('Select a model first.')
      return
    }
    const contents = await Promise.all(files.map(async (path) => {
      try {
        const file = await window.cometflow.project.readFile(path)
        return `File ${path}:\n${file.content.slice(0, 8000)}`
      } catch {
        return ''
      }
    }))
    const prompt = `Question: ${question}\n\nContext:\n${contents.filter(Boolean).join('\n\n')}`
    let output = ''
    const id = crypto.randomUUID()
    const off = window.cometflow.aiCoding.onEvent((event) => {
      if (event.requestId !== id) return
      if (event.type === 'delta') output += event.content
      if (event.type === 'done' || event.type === 'error') {
        setAnswer(output + (event.type === 'error' ? `\n\n${event.message}` : ''))
        off()
      }
    })
    await window.cometflow.aiCoding.run({
      requestId: id,
      task: 'explain',
      model,
      filePath: openFilePath,
      selection: prompt,
      diagnostic: null,
      context: null
    })
  }

  return (
    <div className="codebase-panel">
      <h2>Codebase intelligence</h2>
      <p>
        Indexed {status.indexed} of {status.total} files. {status.ready ? 'Ready.' : 'Working...'}
      </p>
      <button type="button" onClick={() => void window.cometflow.codebase.cancel()}>Cancel</button>
      <button type="button" onClick={() => void window.cometflow.codebase.clear()}>Clear index</button>

      <section>
        <h3>Architecture</h3>
        <ul>
          {outline.map((item) => (
            <li key={item.folder}>{item.folder}: {item.files} files, {item.symbols} symbols</li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Symbol search</h3>
        <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Search symbols or ask a question" />
        <button type="button" onClick={() => void runSearch()}>Search</button>
        <ul>
          {ranked.map((path) => <li key={path}>{path}</li>)}
        </ul>
      </section>

      <section>
        <h3>Health</h3>
        <p>Circular dependencies: {cycles.length}</p>
        <ul>{cycles.map((cycle, index) => <li key={index}>{cycle.join(' -> ')}</li>)}</ul>
        <p>Unused exports: {unused.length}</p>
        <ul>{unused.slice(0, 20).map((item, index) => <li key={index}>{item.file}: {item.name}</li>)}</ul>
      </section>

      <section>
        <h3>Repository Q&A</h3>
        <button type="button" onClick={() => void runQa()}>Ask model</button>
        <pre>{answer}</pre>
      </section>

      <section>
        <h3>Change impact</h3>
        {openFilePath && index && (
          <ul>
            {Object.entries(index.files)
              .filter(([, file]) => file.imports.some((imp) => imp.includes(openFilePath)))
              .map(([path]) => <li key={path}>{path}</li>)}
          </ul>
        )}
      </section>
    </div>
  )
}

function buildGraph(index: CodebaseIndex) {
  const files = new Set(Object.keys(index.files))
  const graph: Record<string, string[]> = {}
  for (const [path, file] of Object.entries(index.files)) {
    const deps: string[] = []
    for (const specifier of file.imports) {
      const resolved = resolveImportPath(path, specifier, files)
      if (resolved) deps.push(resolved)
    }
    graph[path] = deps
  }
  return graph
}