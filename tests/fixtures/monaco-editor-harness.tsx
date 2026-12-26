import '@fontsource-variable/jetbrains-mono'
import { createRoot } from 'react-dom/client'
import { MonacoEditor, type EditorCursor } from '../../src/renderer/src/editor/MonacoEditor'

const params = new URLSearchParams(window.location.search)
const fontSize = Number(params.get('fontSize') ?? 14)

interface HarnessState {
  content: string
  cursor: EditorCursor | null
}

declare global {
  interface Window {
    __editorHarness?: HarnessState
  }
}

const lsp = {
  start: async () => undefined,
  stop: async () => undefined,
  request: async () => null,
  notify: async () => undefined,
  onStatus: () => () => undefined,
  onDiagnostics: () => () => undefined
}

;(window as unknown as { cometflow: unknown }).cometflow = {
  platform: 'win32',
  lsp,
  autocomplete: { complete: async () => ({ suggestion: '' }) }
}

const initial = [
  '/* eslint-disable */',
  'export function greet(name: string): string {',
  '  const unused = 42',
  '  return `Hello ${name}`',
  '}',
  'const pointer = (x: number) => x !== 1',
  "const value: number = 'wrong'",
  ''
].join('\n')

const state: HarnessState = { content: initial, cursor: null }
window.__editorHarness = state

function Harness() {
  return (
    <MonacoEditor
      rootPath="/workspace/sample"
      tabs={[{ path: 'src/index.ts', content: initial, savedContent: initial, language: 'typescript' }]}
      activePath="src/index.ts"
      theme="dark"
      wordWrap={false}
      minimap={false}
      fontSize={fontSize}
      tabSize={2}
      autocompleteEnabled={false}
      autocompleteModel={null}
      autocompleteMaxChars={4096}
      installedModels={[]}
      selectedModel={null}
      ollamaOnline={false}
      onChange={(_path, content) => {
        state.content = content
      }}
      onCursor={(cursor) => {
        state.cursor = cursor
      }}
      onProblems={() => undefined}
      onSave={() => undefined}
      onSaveAll={() => undefined}
      onCloseTab={() => undefined}
      onQuickOpen={() => undefined}
      onCommandPalette={() => undefined}
      onSearchProject={() => undefined}
      onInlineEdit={() => undefined}
    />
  )
}

const container = document.getElementById('root')
if (!container) throw new Error('Harness root not found')
createRoot(container).render(<Harness />)
