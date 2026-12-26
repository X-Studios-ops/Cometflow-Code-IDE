import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import type { EditorTab, EditorTheme } from '@shared/contracts'
import {
  monaco,
  monacoThemeName,
  EDITOR_FONT_FAMILY,
  preloadEditorFont,
  watchEditorFonts
} from './monaco'
import './editor.css'

export interface EditorCursor {
  line: number
  column: number
}

export interface EditorProblem {
  path: string
  severity: 'error' | 'warning' | 'info'
  message: string
  line: number
  column: number
}

export interface EditorHandle {
  focus: () => void
  find: () => void
  goTo: (line: number, column: number) => void
  layout: () => void
  foldAll: () => void
  unfoldAll: () => void
  insertText: (text: string) => void
}

import { resolveAutocompleteModel, buildAutocompleteContext, DEFAULT_AUTOCOMPLETE_DEBOUNCE_MS } from '@shared/autocomplete'
import { filePathToLspUri, joinWorkspacePath, lspUriToFilePath, toWorkspaceRelativePath } from '@shared/lsp'

function languageFromPath(path: string): 'typescript' | 'python' | null {
  if (/\.(ts|tsx|js|jsx)$/.test(path)) return 'typescript'
  if (/\.py$/.test(path)) return 'python'
  return null
}

interface MonacoEditorProps {
  rootPath: string | null
  tabs: EditorTab[]
  activePath: string | null
  theme: EditorTheme
  wordWrap: boolean
  minimap: boolean
  fontSize: number
  tabSize: number
  autocompleteEnabled: boolean
  autocompleteModel: string | null
  autocompleteMaxChars: number
  installedModels: string[]
  selectedModel: string | null
  ollamaOnline: boolean
  onChange: (path: string, content: string) => void
  onCursor: (cursor: EditorCursor | null) => void
  onProblems: (problems: EditorProblem[]) => void
  onSave: () => void
  onSaveAll: () => void
  onCloseTab: () => void
  onQuickOpen: () => void
  onCommandPalette: () => void
  onSearchProject: () => void
  onInlineEdit: () => void
  ref?: Ref<EditorHandle>
}

export function MonacoEditor({
  rootPath,
  tabs,
  activePath,
  theme,
  wordWrap,
  minimap,
  fontSize,
  tabSize,
  autocompleteEnabled,
  autocompleteModel,
  autocompleteMaxChars,
  installedModels,
  selectedModel,
  ollamaOnline,
  onChange,
  onCursor,
  onProblems,
  onSave,
  onSaveAll,
  onCloseTab,
  onQuickOpen,
  onCommandPalette,
  onSearchProject,
  onInlineEdit,
  ref
}: MonacoEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const modelsRef = useRef(new Map<string, monaco.editor.ITextModel>())
  const pathByUriRef = useRef(new Map<string, string>())
  const viewStatesRef = useRef(new Map<string, monaco.editor.ICodeEditorViewState | null>())
  const lspProblemsRef = useRef<EditorProblem[]>([])
  const rootPathRef = useRef(rootPath)
  useEffect(() => {
    rootPathRef.current = rootPath
  })

  const handlersRef = useRef({
    onChange,
    onCursor,
    onProblems,
    onSave,
    onSaveAll,
    onCloseTab,
    onQuickOpen,
    onCommandPalette,
    onSearchProject,
    onInlineEdit
  })
  useEffect(() => {
    handlersRef.current = {
      onChange,
      onCursor,
      onProblems,
      onSave,
      onSaveAll,
      onCloseTab,
      onQuickOpen,
      onCommandPalette,
      onSearchProject,
      onInlineEdit
    }
  })

  const initialRef = useRef({ theme, wordWrap, minimap, fontSize, tabSize })
  useEffect(() => {
    initialRef.current = { theme, wordWrap, minimap, fontSize, tabSize }
  })

  const autocompleteConfigRef = useRef({
    enabled: autocompleteEnabled,
    model: autocompleteModel,
    maxChars: autocompleteMaxChars,
    installedModels,
    selectedModel,
    ollamaOnline
  })
  useEffect(() => {
    autocompleteConfigRef.current = {
      enabled: autocompleteEnabled,
      model: autocompleteModel,
      maxChars: autocompleteMaxChars,
      installedModels,
      selectedModel,
      ollamaOnline
    }
  })

  const collectProblems = useCallback(() => {
    const paths = new Set(modelsRef.current.keys())
    const problems: EditorProblem[] = []

    for (const marker of monaco.editor.getModelMarkers({})) {
      const path = pathByUriRef.current.get(marker.resource.toString())
      if (!path || !paths.has(path)) continue

      const severity =
        marker.severity === monaco.MarkerSeverity.Error
          ? 'error'
          : marker.severity === monaco.MarkerSeverity.Warning
            ? 'warning'
            : 'info'
      problems.push({
        path,
        severity,
        message: marker.message,
        line: marker.startLineNumber,
        column: marker.startColumn
      })
    }

    problems.push(...lspProblemsRef.current)

    problems.sort(
      (left, right) =>
        left.path.localeCompare(right.path) ||
        left.line - right.line ||
        left.column - right.column
    )
    handlersRef.current.onProblems(problems)
  }, [])

  useEffect(() => {
    const unsubscribe = window.cometflow.lsp.onDiagnostics((event) => {
      const filePath = lspUriToFilePath(event.uri)
      const path = toWorkspaceRelativePath(rootPathRef.current ?? '', filePath)
      const mapped: EditorProblem[] = event.diagnostics.map((diagnostic) => {
        const item = diagnostic as { severity?: number; message?: string; range?: { start?: { line?: number; character?: number } } }
        const severity = item.severity === 1 ? 'error' : item.severity === 2 ? 'warning' : 'info'
        return {
          path,
          severity,
          message: item.message ?? 'LSP diagnostic',
          line: (item.range?.start?.line ?? 0) + 1,
          column: (item.range?.start?.character ?? 0) + 1
        }
      })
      lspProblemsRef.current = [...lspProblemsRef.current.filter((problem) => problem.path !== path), ...mapped]
      collectProblems()
    })
    return unsubscribe
  }, [collectProblems])

  useEffect(() => {
    if (!rootPath || !activePath) return
    const language = languageFromPath(activePath)
    if (!language) return
    void window.cometflow.lsp.start({ language, rootPath })
    const model = modelsRef.current.get(activePath)
    if (!model) return
    void window.cometflow.lsp.notify({
      language,
      method: 'textDocument/didOpen',
      params: {
        textDocument: {
          uri: model.uri.toString(),
          languageId: language,
          version: 1,
          text: model.getValue()
        }
      }
    })
  }, [activePath, rootPath])

  useEffect(() => {
    const disposables: monaco.IDisposable[] = []
    const lspLanguageForMonaco = (language: string): 'typescript' | 'python' | null => {
      if (language === 'typescript' || language === 'javascript') return 'typescript'
      if (language === 'python') return 'python'
      return null
    }

    const toRange = (range: { start?: { line?: number; character?: number }; end?: { line?: number; character?: number } } | undefined): monaco.IRange => {
      return {
        startLineNumber: (range?.start?.line ?? 0) + 1,
        startColumn: (range?.start?.character ?? 0) + 1,
        endLineNumber: (range?.end?.line ?? 0) + 1,
        endColumn: (range?.end?.character ?? 0) + 1
      }
    }

    for (const language of ['typescript', 'javascript', 'python']) {
      const lspLanguage = lspLanguageForMonaco(language)
      if (!lspLanguage) continue

      disposables.push(monaco.languages.registerHoverProvider(language, {
        provideHover: async (model, position) => {
          try {
            const result = await window.cometflow.lsp.request({
              language: lspLanguage,
              method: 'textDocument/hover',
              params: {
                textDocument: { uri: model.uri.toString() },
                position: { line: position.lineNumber - 1, character: position.column - 1 }
              }
            }) as { contents?: unknown; range?: unknown } | null
            if (!result) return null
            const contents = Array.isArray(result.contents) ? result.contents : [result.contents]
            const value = contents
              .map((entry) => (typeof entry === 'string' ? entry : (entry as { value?: string })?.value ?? ''))
              .filter(Boolean)
              .join('\n\n')
            if (!value) return null
            return { contents: [{ value }], range: toRange(result.range as never) }
          } catch {
            return null
          }
        }
      }))

      disposables.push(monaco.languages.registerCompletionItemProvider(language, {
        provideCompletionItems: async (model, position) => {
          try {
            const result = await window.cometflow.lsp.request({
              language: lspLanguage,
              method: 'textDocument/completion',
              params: {
                textDocument: { uri: model.uri.toString() },
                position: { line: position.lineNumber - 1, character: position.column - 1 }
              }
            }) as { items?: unknown[] } | unknown[] | null
            const items = Array.isArray(result) ? result : (result as { items?: unknown[] })?.items ?? []
            const suggestions = items.map((item) => {
              const entry = item as { label?: string; insertText?: string; detail?: string }
              return {
                label: entry.label ?? '',
                kind: monaco.languages.CompletionItemKind.Text,
                insertText: entry.insertText ?? entry.label ?? '',
                range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column)
              }
            })
            return { suggestions }
          } catch {
            return { suggestions: [] }
          }
        }
      }))

      disposables.push(monaco.languages.registerDefinitionProvider(language, {
        provideDefinition: async (model, position) => {
          try {
            const result = await window.cometflow.lsp.request({
              language: lspLanguage,
              method: 'textDocument/definition',
              params: {
                textDocument: { uri: model.uri.toString() },
                position: { line: position.lineNumber - 1, character: position.column - 1 }
              }
            })
            const locations = Array.isArray(result) ? result : result ? [result] : []
            return locations.map((location) => {
              const item = location as { uri?: string; targetUri?: string; range?: unknown; targetRange?: unknown; targetSelectionRange?: unknown }
              return {
                uri: monaco.Uri.parse(item.uri ?? item.targetUri ?? ''),
                range: toRange((item.range ?? item.targetRange) as never)
              }
            })
          } catch {
            return []
          }
        }
      }))

      disposables.push(monaco.languages.registerReferenceProvider(language, {
        provideReferences: async (model, position, _context) => {
          try {
            const result = await window.cometflow.lsp.request({
              language: lspLanguage,
              method: 'textDocument/references',
              params: {
                textDocument: { uri: model.uri.toString() },
                position: { line: position.lineNumber - 1, character: position.column - 1 },
                context: { includeDeclaration: true }
              }
            })
            const locations = Array.isArray(result) ? result : result ? [result] : []
            return locations.map((location) => {
              const item = location as { uri?: string; range?: unknown }
              return {
                uri: monaco.Uri.parse(item.uri ?? ''),
                range: toRange(item.range as never)
              }
            })
          } catch {
            return []
          }
        }
      }))

      disposables.push(monaco.languages.registerDocumentSymbolProvider(language, {
        provideDocumentSymbols: async (model) => {
          try {
            const result = await window.cometflow.lsp.request({
              language: lspLanguage,
              method: 'textDocument/documentSymbol',
              params: { textDocument: { uri: model.uri.toString() } }
            })
            const symbols = Array.isArray(result) ? result : []
            const mapSymbol = (symbol: unknown): monaco.languages.DocumentSymbol => {
              const item = symbol as { name?: string; kind?: number; range?: unknown; selectionRange?: unknown; children?: unknown[] }
              return {
                name: item.name ?? '',
                detail: '',
                kind: monaco.languages.SymbolKind.Function,
                tags: [],
                range: toRange(item.range as never),
                selectionRange: toRange((item.selectionRange ?? item.range) as never),
                children: Array.isArray(item.children) ? item.children.map(mapSymbol) : []
              }
            }
            return symbols.map(mapSymbol)
          } catch {
            return []
          }
        }
      }))

      disposables.push(monaco.languages.registerRenameProvider(language, {
        provideRenameEdits: async (model, position, newName) => {
          try {
            const result = await window.cometflow.lsp.request({
              language: lspLanguage,
              method: 'textDocument/rename',
              params: {
                textDocument: { uri: model.uri.toString() },
                position: { line: position.lineNumber - 1, character: position.column - 1 },
                newName
              }
            }) as { changes?: Record<string, unknown[]>; documentChanges?: unknown[] } | null
            if (!result) return null
            const edits: unknown[] = []
            if (result.changes) {
              for (const [uri, changes] of Object.entries(result.changes)) {
                for (const change of changes as { range?: unknown; newText?: string }[]) {
                  edits.push({
                    resource: monaco.Uri.parse(uri),
                    textEdit: {
                      range: toRange(change.range as never),
                      text: change.newText ?? ''
                    },
                    versionId: model.getVersionId()
                  })
                }
              }
            }
            return { edits } as never
          } catch {
            return null
          }
        }
      }))
    }

    return () => {
      disposables.forEach((disposable) => disposable.dispose())
    }
  }, [])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const initial = initialRef.current
    const editor = monaco.editor.create(container, {
      model: null,
      theme: monacoThemeName(initial.theme),
      automaticLayout: true,
      fontSize: initial.fontSize,
      fontFamily: EDITOR_FONT_FAMILY,
      fontLigatures: true,
      minimap: { enabled: initial.minimap, renderCharacters: false, showSlider: 'mouseover' },
      wordWrap: initial.wordWrap ? 'on' : 'off',
      lineNumbers: 'on',
      lineNumbersMinChars: 3,
      glyphMargin: false,
      folding: true,
      renderLineHighlight: 'all',
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
      padding: { top: 14, bottom: 24 },
      bracketPairColorization: { enabled: true },
      guides: { bracketPairs: true, indentation: true },
      tabSize: initial.tabSize,
      detectIndentation: true,
      stickyScroll: { enabled: true },
      fixedOverflowWidgets: true,
      scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false }
    })
    editorRef.current = editor

    // The editor can mount before the bundled mono font is ready. Re-measure
    // the font cache when the face arrives so the caret and clicks line up
    // with the glyphs that are actually on screen.
    let fontsDisposed = false
    const remeasureFonts = (): void => {
      if (fontsDisposed || editorRef.current !== editor) return
      monaco.editor.remeasureFonts()
      editor.layout()
    }
    const stopFontWatch = watchEditorFonts(remeasureFonts)
    void preloadEditorFont(initial.fontSize).then(remeasureFonts)

    const models = modelsRef.current
    const pathByUri = pathByUriRef.current
    const viewStates = viewStatesRef.current

    const contentSub = editor.onDidChangeModelContent(() => {
      const model = editor.getModel()
      if (!model) return
      const path = pathByUri.get(model.uri.toString())
      if (!path) return
      handlersRef.current.onChange(path, model.getValue())
    })

    const cursorSub = editor.onDidChangeCursorPosition((event) => {
      if (!editor.getModel()) return
      handlersRef.current.onCursor({
        line: event.position.lineNumber,
        column: event.position.column
      })
    })

    const selectionSub = editor.onDidChangeCursorSelection(() => {
      const model = editor.getModel()
      const selection = editor.getSelection()
      if (!model || !selection || selection.isEmpty()) {
        ;((window as unknown) as { __cometflowEditorSelection?: unknown }).__cometflowEditorSelection = null
        return
      }
      const text = model.getValueInRange(selection)
      const path = pathByUri.get(model.uri.toString()) ?? null
      ;((window as unknown) as { __cometflowEditorSelection?: unknown }).__cometflowEditorSelection = {
        path,
        text,
        startLine: selection.startLineNumber,
        endLine: selection.endLineNumber
      }
    })

    const markerSub = monaco.editor.onDidChangeMarkers(() => collectProblems())

    const showingRef = { current: false }
    const inlineProvider = monaco.languages.registerInlineCompletionsProvider('*', {
      provideInlineCompletions: async (model, position, _context, token) => {
        if (showingRef.current) return { items: [] }
        const config = autocompleteConfigRef.current
        const resolvedModel = resolveAutocompleteModel(
          config.installedModels,
          config.model,
          config.selectedModel
        )
        if (!config.enabled || !config.ollamaOnline || !resolvedModel) return { items: [] }

        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, DEFAULT_AUTOCOMPLETE_DEBOUNCE_MS)
          token.onCancellationRequested(() => {
            window.clearTimeout(timer)
            resolve()
          })
        })
        if (token.isCancellationRequested) return { items: [] }

        const fullText = model.getValue()
        const offset = model.getOffsetAt(position)
        const { prefix, suffix } = buildAutocompleteContext(fullText, offset)
        if (prefix.trim().length === 0 && suffix.trim().length === 0) return { items: [] }

        const requestId = `ac-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        try {
          const result = await window.cometflow.autocomplete.complete({
            requestId,
            model: resolvedModel,
            prefix,
            suffix,
            language: model.getLanguageId(),
            maxChars: config.maxChars
          })
          if (token.isCancellationRequested) return { items: [] }
          const suggestion = result.suggestion
          if (suggestion.length === 0) return { items: [] }
          showingRef.current = true
          return {
            items: [
              {
                insertText: suggestion,
                range: new monaco.Range(
                  position.lineNumber,
                  position.column,
                  position.lineNumber,
                  position.column
                )
              }
            ]
          }
        } catch {
          return { items: [] }
        }
      },
      disposeInlineCompletions: () => {
        showingRef.current = false
      }
    })

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () =>
      handlersRef.current.onSave()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyS, () =>
      handlersRef.current.onSaveAll()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyW, () =>
      handlersRef.current.onCloseTab()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyP, () =>
      handlersRef.current.onQuickOpen()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyP, () =>
      handlersRef.current.onCommandPalette()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, () =>
      handlersRef.current.onSearchProject()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK, () =>
      handlersRef.current.onInlineEdit()
    )

    return () => {
      fontsDisposed = true
      stopFontWatch()
      inlineProvider.dispose()
      markerSub.dispose()
      contentSub.dispose()
      cursorSub.dispose()
      selectionSub.dispose()
      editor.dispose()
      editorRef.current = null
      for (const model of models.values()) model.dispose()
      models.clear()
      pathByUri.clear()
      viewStates.clear()
    }
  }, [collectProblems])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return

    const models = modelsRef.current
    const pathByUri = pathByUriRef.current
    const alive = new Set(tabs.map((tab) => tab.path))
    let modelsChanged = false

    for (const [path, model] of Array.from(models.entries())) {
      if (alive.has(path)) continue
      if (editor.getModel() === model) editor.setModel(null)
      pathByUri.delete(model.uri.toString())
      model.dispose()
      models.delete(path)
      viewStatesRef.current.delete(path)
      modelsChanged = true
    }

    for (const tab of tabs) {
      const existing = models.get(tab.path)
      if (!existing) {
        const absolutePath = rootPath ? joinWorkspacePath(rootPath, tab.path) : tab.path
        const uri = monaco.Uri.parse(filePathToLspUri(absolutePath))
        const model = monaco.editor.createModel(tab.content, tab.language, uri)
        models.set(tab.path, model)
        pathByUri.set(uri.toString(), tab.path)
        modelsChanged = true
      } else if (existing.getLanguageId() !== tab.language) {
        monaco.editor.setModelLanguage(existing, tab.language)
      }
    }

    const previousModel = editor.getModel()
    const previousPath = previousModel ? pathByUri.get(previousModel.uri.toString()) : undefined
    const nextModel = activePath ? (models.get(activePath) ?? null) : null

    if (nextModel !== previousModel) {
      if (previousPath && previousModel) {
        viewStatesRef.current.set(previousPath, editor.saveViewState())
      }
      editor.setModel(nextModel)
      if (nextModel && activePath) {
        const savedState = viewStatesRef.current.get(activePath)
        if (savedState) editor.restoreViewState(savedState)
        const position = editor.getPosition()
        handlersRef.current.onCursor(
          position ? { line: position.lineNumber, column: position.column } : null
        )
        editor.focus()
      } else {
        handlersRef.current.onCursor(null)
      }
    }

    if (modelsChanged) collectProblems()
  }, [tabs, activePath, rootPath, collectProblems])

  useEffect(() => {
    monaco.editor.setTheme(monacoThemeName(theme))
  }, [theme])

  useEffect(() => {
    editorRef.current?.updateOptions({ wordWrap: wordWrap ? 'on' : 'off' })
  }, [wordWrap])

  useEffect(() => {
    editorRef.current?.updateOptions({
      minimap: { enabled: minimap, renderCharacters: false, showSlider: 'mouseover' }
    })
  }, [minimap])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    editor.updateOptions({ fontSize })
    let active = true
    void preloadEditorFont(fontSize).then(() => {
      if (!active || editorRef.current !== editor) return
      monaco.editor.remeasureFonts()
      editor.layout()
    })
    return () => {
      active = false
    }
  }, [fontSize])

  useEffect(() => {
    editorRef.current?.updateOptions({ tabSize })
  }, [tabSize])

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        editorRef.current?.focus()
      },
      find() {
        const editor = editorRef.current
        if (!editor?.getModel()) return
        editor.focus()
        void editor.getAction('actions.find')?.run()
      },
      goTo(line, column) {
        const editor = editorRef.current
        const model = editor?.getModel()
        if (!editor || !model) return

        const lineNumber = Math.min(Math.max(1, line), model.getLineCount())
        const maxColumn = model.getLineMaxColumn(lineNumber)
        const position = { lineNumber, column: Math.min(Math.max(1, column), maxColumn) }
        editor.setPosition(position)
        editor.revealPositionInCenter(position)
        editor.focus()
      },
      layout() {
        editorRef.current?.layout()
      },
      foldAll() {
        void editorRef.current?.getAction('editor.foldAll')?.run()
      },
      unfoldAll() {
        void editorRef.current?.getAction('editor.unfoldAll')?.run()
      },
      insertText(text) {
        const editor = editorRef.current
        if (!editor) return
        const selection = editor.getSelection()
        if (!selection) return
        editor.executeEdits('snippet', [{ range: selection, text }])
      }
    }),
    []
  )

  return <div className="editor-host" ref={containerRef} />
}
