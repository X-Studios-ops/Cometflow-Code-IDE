import { useState } from 'react'
import { templateFiles } from '@shared/project-tools'

const templates = ['empty', 'node-ts', 'python', 'static', 'electron']

const nextCommands: Record<string, string[]> = {
  'node-ts': ['npm install', 'npm run build', 'npm start'],
  python: ['python main.py'],
  static: ['Open index.html in a browser'],
  electron: ['npm install', 'npm start'],
  empty: ['Add files and run your tools']
}

export function TemplateDialog({ onClose }: { onClose: () => void }) {
  const [template, setTemplate] = useState('empty')
  const [message, setMessage] = useState('')

  const create = async () => {
    const opened = await window.cometflow.project.openDialog()
    if (!opened || !opened.path) return
    const entries = (await window.cometflow.project.list('.', false)) as { name: string }[]
    if (entries.length > 0) {
      setMessage('The selected folder is not empty.')
      return
    }
    for (const file of templateFiles(template)) {
      await window.cometflow.project.writeFile(file.path, file.content)
    }
    setMessage(`Created ${template}. Next: ${(nextCommands[template] ?? []).join('; ')}`)
  }

  return (
    <div className="models-dialog" role="dialog">
      <h3>New project from template</h3>
      <select value={template} onChange={(event) => setTemplate(event.target.value)}>
        {templates.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
      <button type="button" onClick={() => void create()}>Create</button>
      <button type="button" onClick={onClose}>Close</button>
      {message && <p>{message}</p>}
    </div>
  )
}